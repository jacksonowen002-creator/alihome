import { randomUUID } from "node:crypto";
import { and, desc, eq, isNotNull, isNull, lte, sql } from "drizzle-orm";
import type { Deps } from "../../deps.js";
import { bookings, complaints, listings, reviews, users, type DisputeDecisionRow, type DisputeMessage } from "../../db/schema.js";
import { badRequest, conflict, forbidden, notFound, tooMany } from "../../lib/errors.js";
import type { AuthUser } from "../auth/tokens.js";
import type { BookingDTO, BookingNote, BookingService } from "../bookings/service.js";
import { assertMove } from "../bookings/rules.js";
import { LISTINGS_KEY } from "../catalog/routes.js";
import type { Exec } from "../chat/service.js";
import type { NotificationService } from "../notifications/service.js";
import { heldPayment, settle } from "../payments/ledger.js";

/** Same shape as the frontend's Complaint (src/lib/data/types.ts), plus `ref`. */
export type ComplaintDTO = {
  id: string;
  ref: string;
  bookingId: string;
  reason: string;
  details: string;
  photos: string[];
  status: "open" | "investigating" | "refund_recorded" | "resolved";
  at: string;
  refund?: number;
  dispute?: {
    want: "fix" | "partial" | "full";
    response?: { text: string; photos: string[]; at: string };
    decision?: DisputeDecisionRow;
    /** The provider gives their side by then (absent once they have, or on disputes from before deadlines). */
    respondBy?: string;
    thread: DisputeMessage[];
  };
};

/** The provider has this long to give their side before the admin decides without it. */
export const DISPUTE_RESPONSE_HOURS = 48;
/** The provider is reminded once when this much of the time is left. */
const DISPUTE_REMIND_HOURS_LEFT = 24;
/** Messages in one dispute's conversation, and per person per day: room to explain, not to flood. */
const DISPUTE_MAX_MESSAGES = 60;
const DISPUTE_MESSAGES_PER_DAY = 30;
/** Evidence photos per message. Phone photos are downscaled in the browser to well under this size. */
export const EVIDENCE_MAX_PHOTOS = 4;
export const EVIDENCE_MAX_CHARS = 700_000;
const DATA_IMAGE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;
const HOUR = 3_600_000;

/** Five complaints a day per customer: enough for real problems, not for flooding the support desk. */
const COMPLAINTS_PER_DAY = 5;
const naira = (n: number) => `₦${n.toLocaleString("en-NG")}`;
const at = (b: BookingDTO) => `/bookings/${b.id}`;

const toDTO = (c: typeof complaints.$inferSelect): ComplaintDTO => ({
  id: c.id,
  ref: c.ref,
  bookingId: c.bookingId,
  reason: c.reason,
  details: c.details,
  photos: c.photos,
  status: c.status,
  at: c.createdAt.toISOString(),
  ...(c.refund ? { refund: c.refund } : {}),
  ...(c.want
    ? {
        dispute: {
          want: c.want,
          ...(c.response ? { response: c.response } : {}),
          ...(c.decision ? { decision: c.decision } : {}),
          ...(c.respondBy && !c.response && !c.decision ? { respondBy: c.respondBy.toISOString() } : {}),
          thread: c.thread,
        },
      }
    : {}),
});

const lagosTime = (d: Date) => d.toLocaleString("en-GB", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function createFeedbackService(deps: Deps, bookings_: BookingService, notes: NotificationService) {
  const { db, kv, cache } = deps;
  const { transition } = bookings_;

  /** The open dispute on a booking, locked. Call inside a booking transition (booking first, then complaint). */
  async function openDispute(tx: Exec, bookingId: string) {
    const [c] = await tx
      .select()
      .from(complaints)
      .where(and(eq(complaints.bookingId, bookingId), isNotNull(complaints.want), sql`${complaints.decision} is null`))
      .for("update");
    return c;
  }

  /**
   * Evidence photos: files from Alihome's storage, or (until storage is connected) small images sent inline
   * as data URLs. Only JPEG, PNG and WebP, so nothing that runs script can be shown to the other side.
   */
  async function checkEvidence(ownerId: string | null, photos: string[]) {
    if (photos.length > EVIDENCE_MAX_PHOTOS) throw badRequest(`Up to ${EVIDENCE_MAX_PHOTOS} photos at a time`);
    const inline = photos.filter((p) => p.startsWith("data:"));
    if (inline.some((p) => p.length > EVIDENCE_MAX_CHARS || !DATA_IMAGE.test(p))) throw badRequest("Photos must be JPG, PNG or WebP images under 500 KB");
    await deps.files.claim(ownerId, photos.filter((p) => !p.startsWith("data:")));
  }

  /** The listing's rating from its visible reviews, stored ×10 as an integer (4.8 → 48). */
  async function rerate(tx: Exec, listingId: string) {
    await tx.execute(sql`
      update listings set
        rating_x10 = coalesce((select round(avg(stars) * 10) from reviews where listing_id = ${listingId} and not hidden), 0),
        reviews = (select count(*) from reviews where listing_id = ${listingId} and not hidden)
      where id = ${listingId}`);
  }

  return {
    /**
     * A customer's complaint about one of their bookings. With `want`, on a job in progress whose money is held,
     * it opens a dispute: in_progress → disputed, the money stays held and the 3-day release stops.
     */
    async create(user: AuthUser, input: { bookingId: string; reason: string; details: string; photos: string[]; want?: "fix" | "partial" | "full" }) {
      if (user.role !== "customer") throw forbidden();
      await checkEvidence(user.id, input.photos);
      const [b] = await db.select({ id: bookings.id }).from(bookings).where(and(eq(bookings.id, input.bookingId), eq(bookings.customerId, user.id)));
      if (!b) throw notFound("Booking not found");
      if ((await kv.incr(`rl:complaint:${user.id}`, 86_400)) > COMPLAINTS_PER_DAY) throw tooMany("You've sent several complaints today. Our team will reply to those first.", 86_400);

      let row: typeof complaints.$inferSelect | undefined;
      const values = { bookingId: input.bookingId, customerId: user.id, reason: input.reason, details: input.details, photos: input.photos };
      await transition(user, input.bookingId, "customer", async (bk, tx, now) => {
        const insert = (want?: "fix" | "partial" | "full") =>
          tx
            .insert(complaints)
            .values({ ...values, providerId: bk.providerId, want, ...(want ? { respondBy: new Date(now.getTime() + DISPUTE_RESPONSE_HOURS * HOUR) } : {}), createdAt: now })
            .returning()
            .then((r) => r[0]!);
        if (!input.want) {
          row = await insert();
          return { events: [], notify: () => [{ to: "customer", kind: "complaint", title: `Complaint ${row!.ref} received`, body: "Our support team replies by email and in-app within 24 hours.", href: "/help" }] };
        }
        if (bk.status !== "in_progress" || !(await heldPayment(tx, bk.id))) throw conflict("A dispute can be opened on a job in progress while Alihome still holds the payment.");
        assertMove(bk.status, "disputed");
        await tx.update(bookings).set({ status: "disputed", updatedAt: now }).where(eq(bookings.id, bk.id));
        row = await insert(input.want);
        const ref = row.ref;
        return {
          events: [{ type: "disputed", note: input.reason }],
          notify: (d) => [
            // (The Alihome team is emailed after the dispute is saved.)
            { to: "customer", kind: "complaint", title: `Dispute ${ref} opened`, body: `${naira(d.payment?.amount ?? 0)} stays with Alihome until we decide. The provider has been asked to respond.`, href: at(d) },
            { to: "provider", kind: "complaint", title: `${d.customer.name} opened a dispute`, body: `${d.title} · ${input.reason}. Payment stays held. Give your side by ${lagosTime(row!.respondBy!)}.`, href: `/provider/requests?id=${d.id}` },
          ],
        };
      });
      notes.alertAdmins(`${row!.want ? "New dispute" : "New complaint"} ${row!.ref}`, `${row!.reason}\n\n${row!.details}`, `/admin/complaints?id=${row!.id}`);
      return toDTO(row!);
    },

    /** Customers see their complaints; providers see the disputes on their jobs (to answer them). */
    async list(user: AuthUser) {
      const where = user.role === "provider" ? and(eq(complaints.providerId, user.id), isNotNull(complaints.want)) : eq(complaints.customerId, user.id);
      const rows = await db.select().from(complaints).where(where).orderBy(desc(complaints.createdAt)).limit(100);
      return rows.map(toDTO);
    },

    /** The provider's side of an open dispute: once, before the decision. */
    async respond(user: AuthUser, id: string, input: { text: string; photos: string[] }) {
      await checkEvidence(user.id, input.photos);
      const [c] = await db.select({ bookingId: complaints.bookingId }).from(complaints).where(and(eq(complaints.id, id), eq(complaints.providerId, user.id), isNotNull(complaints.want)));
      if (!c) throw notFound("Dispute not found");
      let row: typeof complaints.$inferSelect | undefined;
      await transition(user, c.bookingId, "provider", async (_bk, tx, now) => {
        const [open] = await tx.select().from(complaints).where(eq(complaints.id, id)).for("update");
        if (!open || open.decision || open.response) throw conflict("This dispute already has your response, or has been decided.");
        [row] = await tx
          .update(complaints)
          .set({ response: { text: input.text, photos: input.photos, at: now.toISOString() } })
          .where(eq(complaints.id, id))
          .returning();
        return { events: [], notify: (d) => [{ to: "customer", kind: "complaint", title: "The provider responded", body: `Dispute ${open.ref} is with the Alihome team for a decision.`, href: at(d) }] };
      });
      return toDTO(row!);
    },

    /**
     * The admin's decision on an open dispute (the admin desk calls this in milestone 5). Settles the held
     * money in the same transaction: release, fix (back to in progress, money stays held), partial or full refund.
     */
    async decide(admin: AuthUser, id: string, input: { type: DisputeDecisionRow["type"]; refund?: number; note: string; override?: boolean }) {
      if (admin.role !== "admin") throw forbidden();
      const [c] = await db.select({ bookingId: complaints.bookingId }).from(complaints).where(eq(complaints.id, id));
      if (!c) throw notFound("Dispute not found");
      let row: typeof complaints.$inferSelect | undefined;
      await transition("system", c.bookingId, "system", async (bk, tx, now) => {
        const [open] = await tx.select().from(complaints).where(eq(complaints.id, id)).for("update");
        if (!open?.want || open.decision || bk.status !== "disputed") throw conflict("This dispute has already been decided.");
        // Both sides are heard: without the provider's answer, wait for their deadline unless the admin confirms both agree.
        if (!open.response && open.respondBy && now < open.respondBy && !input.override) {
          throw conflict(`The provider has until ${lagosTime(open.respondBy)} to give their side. Decide now only if both parties agree.`);
        }
        const p = await heldPayment(tx, bk.id);
        if (!p) throw conflict("There's no held payment on this booking.");
        const refund = input.type === "full" ? p.amount : input.type === "partial" ? (input.refund ?? 0) : 0;
        if (input.type === "partial" && !(Number.isInteger(refund) && refund > 0 && refund < p.amount)) throw badRequest(`A partial refund is between ₦1 and ${naira(p.amount - 1)}.`);

        const events: { type: string; note?: string }[] = [];
        if (input.type === "fix") {
          assertMove(bk.status, "in_progress");
          await tx.update(bookings).set({ status: "in_progress", providerDoneAt: null, payRemindedAt: null, updatedAt: now }).where(eq(bookings.id, bk.id));
          events.push({ type: "fix_agreed" });
        } else {
          const to = input.type === "full" ? "cancelled" : "completed";
          assertMove(bk.status, to);
          await tx.update(bookings).set({ status: to, ...(to === "cancelled" ? { cancelReason: "Dispute decided: full refund" } : {}), updatedAt: now }).where(eq(bookings.id, bk.id));
          events.push(...(await settle(tx, bk, p, refund, now)));
        }
        const decision: DisputeDecisionRow = { type: input.type, refund, note: input.note, at: now.toISOString(), by: "admin" };
        [row] = await tx.update(complaints).set({ decision, status: "resolved", refund: refund || null }).where(eq(complaints.id, id)).returning();
        const what = { release: "Payment released to the provider", fix: "The provider will return to fix the work. Payment stays held", partial: `${naira(refund)} refunded, the rest released to the provider`, full: `Full refund of ${naira(p.amount)}` }[input.type];
        return {
          events,
          ...(refund ? { after: bookings_.kickRefunds } : {}),
          notify: (d): BookingNote[] => [
            { to: "customer", kind: "complaint", title: `Dispute ${open.ref} decided`, body: `${what}. ${input.note}`, href: at(d) },
            { to: "provider", kind: "complaint", title: `Dispute ${open.ref} decided`, body: `${what}. ${input.note}`, href: `/provider/requests?id=${d.id}` },
          ],
        };
      });
      return toDTO(row!);
    },

    /**
     * A message in an open dispute's conversation, from the customer, the provider or the Alihome team (with
     * photo evidence). Everyone on the dispute sees it; the other side is notified.
     */
    async message(user: AuthUser | { role: "admin"; id: string; name: string }, id: string, input: { text: string; photos: string[] }) {
      await checkEvidence(user.role === "admin" ? null : user.id, input.photos);
      const from = user.role === "admin" ? "admin" : user.role === "provider" ? "provider" : user.role === "customer" ? "customer" : null;
      if (!from) throw forbidden();
      const [c] = await db
        .select({ bookingId: complaints.bookingId })
        .from(complaints)
        .where(and(eq(complaints.id, id), isNotNull(complaints.want), from === "admin" ? undefined : from === "provider" ? eq(complaints.providerId, user.id) : eq(complaints.customerId, user.id)));
      if (!c) throw notFound("Dispute not found");
      if (from !== "admin" && (await kv.incr(`rl:dispute-msg:${user.id}`, 86_400)) > DISPUTE_MESSAGES_PER_DAY) throw tooMany("You've sent a lot of messages today. The Alihome team will read them and reply.", 86_400);
      let row: typeof complaints.$inferSelect | undefined;
      const actor = from === "admin" ? "system" : (user as AuthUser);
      await transition(actor, c.bookingId, from === "admin" ? "system" : from, async (_bk, tx, now) => {
        const [open] = await tx.select().from(complaints).where(eq(complaints.id, id)).for("update");
        if (!open || open.decision) throw conflict("This dispute has been decided. Contact support for anything else.");
        if (open.thread.length >= DISPUTE_MAX_MESSAGES) throw conflict("This conversation is full. The Alihome team will decide from what's here.");
        const name =
          from === "admin"
            ? `${(user as { name: string }).name} · Alihome`
            : ((await tx.select({ name: users.name }).from(users).where(eq(users.id, user.id)))[0]?.name ?? (from === "customer" ? "Customer" : "Provider"));
        const msg: DisputeMessage = { id: randomUUID(), from, name, text: input.text, photos: input.photos, at: now.toISOString() };
        [row] = await tx
          .update(complaints)
          .set({
            thread: sql`${complaints.thread} || ${JSON.stringify([msg])}::jsonb`,
            // The provider's first message is their side of the dispute (it meets the deadline).
            ...(from === "provider" && !open.response ? { response: { text: input.text, photos: input.photos, at: msg.at } } : {}),
            ...(from === "admin" && open.status === "open" ? { status: "investigating" as const } : {}),
          })
          .where(eq(complaints.id, id))
          .returning();
        const short = input.text.length > 90 ? `${input.text.slice(0, 90)}…` : input.text;
        return {
          events: [],
          notify: (d): BookingNote[] => [
            ...(from !== "customer" ? [{ to: "customer" as const, kind: "complaint" as const, title: from === "admin" ? `Alihome on dispute ${open.ref}` : `${d.provider.name} on dispute ${open.ref}`, body: short, href: at(d) }] : []),
            ...(from !== "provider" ? [{ to: "provider" as const, kind: "complaint" as const, title: from === "admin" ? `Alihome on dispute ${open.ref}` : `${d.customer.name} on dispute ${open.ref}`, body: short, href: `/provider/requests?id=${d.id}` }] : []),
          ],
        };
      });
      return { ...toDTO(row!), notes: row!.notes };
    },

    /**
     * Reminds providers once when a dispute is waiting on their side and the deadline is near. Run by the sweep;
     * the row is claimed before the notification, so two servers never both send it.
     */
    async remindDisputes(now = new Date()) {
      const due = await db
        .select({ id: complaints.id, bookingId: complaints.bookingId })
        .from(complaints)
        .where(and(isNotNull(complaints.want), isNull(complaints.decision), isNull(complaints.response), isNull(complaints.remindedAt), lte(complaints.respondBy, new Date(now.getTime() + DISPUTE_REMIND_HOURS_LEFT * HOUR))))
        .limit(50);
      let sent = 0;
      for (const d of due) {
        try {
          await transition("system", d.bookingId, "system", async (_bk, tx, t) => {
            const [c] = await tx
              .update(complaints)
              .set({ remindedAt: t })
              .where(and(eq(complaints.id, d.id), isNull(complaints.remindedAt), isNull(complaints.response), isNull(complaints.decision)))
              .returning();
            if (!c) return { events: [] };
            sent++;
            const late = c.respondBy! <= t;
            return {
              events: [],
              notify: (b): BookingNote[] => [
                {
                  to: "provider",
                  kind: "complaint",
                  title: late ? `Dispute ${c.ref}: your time to respond has passed` : `Dispute ${c.ref} needs your side`,
                  body: late ? "Alihome will decide from the customer's side and the chat. Respond now if you still can." : `Respond by ${lagosTime(c.respondBy!)}, or Alihome decides without your side. ${naira(b.payment?.amount ?? 0)} stays held.`,
                  href: `/provider/requests?id=${b.id}`,
                },
              ],
            };
          });
        } catch {
          // The booking changed under us (decided, for example): nothing to remind.
        }
      }
      return sent;
    },

    /* ---------- admin desk (milestone 5) ---------- */

    /** One complaint with the admin's notes. */
    async adminGet(id: string) {
      const [c] = await db.select().from(complaints).where(eq(complaints.id, id));
      if (!c) throw notFound("Complaint not found");
      return { ...toDTO(c), notes: c.notes };
    },

    /** Every complaint, newest first, with the admin's notes. */
    async adminList(limit = 500) {
      const rows = await db.select().from(complaints).orderBy(desc(complaints.createdAt)).limit(limit);
      return rows.map((c) => ({ ...toDTO(c), notes: c.notes }));
    },

    /**
     * The admin works a complaint: a note, a new status, or a refund recorded (paid out in the provider's dashboard by hand for
     * complaints that aren't disputes). An open dispute closes only through `decide`, because its money is held.
     */
    async adminUpdate(adminName: string, id: string, input: { status?: ComplaintDTO["status"]; note?: string; refund?: number }) {
      const [c] = await db.select({ bookingId: complaints.bookingId }).from(complaints).where(eq(complaints.id, id));
      if (!c) throw notFound("Complaint not found");
      let row: typeof complaints.$inferSelect | undefined;
      await transition("system", c.bookingId, "system", async (_bk, tx, now) => {
        const [cur] = await tx.select().from(complaints).where(eq(complaints.id, id)).for("update");
        if (!cur) throw notFound("Complaint not found");
        const status = input.refund ? "refund_recorded" : input.status;
        if (cur.want && !cur.decision && (status === "resolved" || status === "refund_recorded")) throw conflict("Decide the dispute first: its payment is still held.");
        const text = input.note?.trim() || (input.refund ? `Refund of ${naira(input.refund)} recorded.` : status ? `Status: ${status.replace("_", " ")}.` : "");
        const notes = text ? [...cur.notes, { who: adminName, at: now.toISOString(), text }] : cur.notes;
        [row] = await tx
          .update(complaints)
          .set({ notes, ...(status ? { status } : {}), ...(input.refund ? { refund: input.refund } : {}) })
          .where(eq(complaints.id, id))
          .returning();
        const label = status && status !== cur.status ? { open: "reopened", investigating: "being investigated", refund_recorded: "refunded", resolved: "resolved" }[status] : null;
        return {
          events: [],
          ...(label
            ? { notify: (d: BookingDTO): BookingNote[] => [{ to: "customer", kind: "complaint", title: `Complaint ${cur.ref} ${label}`, body: input.refund ? `A refund of ${naira(input.refund)} was recorded for ${d.ref}.` : `Your complaint about ${d.ref} is ${label}.`, href: at(d) }] }
            : {}),
        };
      });
      return { ...toDTO(row!), notes: row!.notes };
    },

    /** Hides a review (abuse, contact details) or shows it again. The service's rating counts visible reviews only. */
    async hideReview(bookingId: string, hidden: boolean) {
      const [r] = await db.update(reviews).set({ hidden }).where(eq(reviews.bookingId, bookingId)).returning({ listingId: reviews.listingId });
      if (!r) throw notFound("Review not found");
      await db.transaction((tx) => rerate(tx, r.listingId));
      await cache.invalidate(LISTINGS_KEY);
    },

    /** The customer's review of a completed job: once. Updates the service's rating. */
    async review(user: AuthUser, bookingId: string, input: { stars: number; tags: string[]; text: string; photos: string[] }) {
      await deps.files.claim(user.id, input.photos);
      let listingId = "";
      const dto = await transition(user, bookingId, "customer", async (bk, tx, now) => {
        if (bk.status !== "completed") throw conflict("You can review a job once it's completed.");
        const inserted = await tx
          .insert(reviews)
          .values({ bookingId: bk.id, listingId: bk.listingId, providerId: bk.providerId, customerId: user.id, ...input, createdAt: now })
          .onConflictDoNothing()
          .returning({ id: reviews.id });
        if (!inserted.length) throw conflict("You've already reviewed this job.");
        await rerate(tx, bk.listingId);
        listingId = bk.listingId;
        return {
          events: [{ type: "reviewed" }],
          notify: (d) => [{ to: "provider", kind: "review", title: `New ${input.stars}-star review`, body: `${d.customer.name}${input.text ? `: “${input.text.slice(0, 80)}”` : ""}`, href: "/provider" }],
        };
      });
      if (listingId) await cache.invalidate(LISTINGS_KEY);
      return dto;
    },

    /** Public reviews of a service, newest first. Reviewers are shown by first name and initial only. */
    async listingReviews(slug: string, limit = 20) {
      const rows = await db
        .select({ r: reviews, name: users.name })
        .from(reviews)
        .innerJoin(listings, eq(listings.id, reviews.listingId))
        .innerJoin(users, eq(users.id, reviews.customerId))
        .where(and(eq(listings.slug, slug), eq(listings.live, true), eq(reviews.hidden, false)))
        .orderBy(desc(reviews.createdAt))
        .limit(limit);
      return rows.map(({ r, name }) => {
        const [f, l] = name.split(" ");
        return { id: r.id, stars: r.stars, tags: r.tags, text: r.text, photos: r.photos, at: r.createdAt.toISOString(), by: `${f}${l ? ` ${l[0]}.` : ""}` };
      });
    },
  };
}
export type FeedbackService = ReturnType<typeof createFeedbackService>;
