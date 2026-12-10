import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import type { Deps } from "../../deps.js";
import { bookings, complaints, listings, reviews, users, type DisputeDecisionRow } from "../../db/schema.js";
import { badRequest, conflict, forbidden, notFound, tooMany } from "../../lib/errors.js";
import type { AuthUser } from "../auth/tokens.js";
import type { BookingDTO, BookingNote, BookingService } from "../bookings/service.js";
import { assertMove } from "../bookings/rules.js";
import { LISTINGS_KEY } from "../catalog/routes.js";
import type { Exec } from "../chat/service.js";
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
  dispute?: { want: "fix" | "partial" | "full"; response?: { text: string; photos: string[]; at: string }; decision?: DisputeDecisionRow };
};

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
  ...(c.want ? { dispute: { want: c.want, ...(c.response ? { response: c.response } : {}), ...(c.decision ? { decision: c.decision } : {}) } } : {}),
});

export function createFeedbackService(deps: Deps, bookings_: BookingService) {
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
      bookings_.checkPhotos(input.photos);
      const [b] = await db.select({ id: bookings.id }).from(bookings).where(and(eq(bookings.id, input.bookingId), eq(bookings.customerId, user.id)));
      if (!b) throw notFound("Booking not found");
      if ((await kv.incr(`rl:complaint:${user.id}`, 86_400)) > COMPLAINTS_PER_DAY) throw tooMany("You've sent several complaints today. Our team will reply to those first.", 86_400);

      let row: typeof complaints.$inferSelect | undefined;
      const values = { bookingId: input.bookingId, customerId: user.id, reason: input.reason, details: input.details, photos: input.photos };
      await transition(user, input.bookingId, "customer", async (bk, tx, now) => {
        const insert = (want?: "fix" | "partial" | "full") =>
          tx
            .insert(complaints)
            .values({ ...values, providerId: bk.providerId, want, createdAt: now })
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
            { to: "customer", kind: "complaint", title: `Dispute ${ref} opened`, body: `${naira(d.payment?.amount ?? 0)} stays with Alihome until we decide. The provider has been asked to respond.`, href: at(d) },
            { to: "provider", kind: "complaint", title: `${d.customer.name} opened a dispute`, body: `${d.title} · ${input.reason}. Payment stays held. Give your side.`, href: `/provider/requests?id=${d.id}` },
          ],
        };
      });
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
      bookings_.checkPhotos(input.photos);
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
    async decide(admin: AuthUser, id: string, input: { type: DisputeDecisionRow["type"]; refund?: number; note: string }) {
      if (admin.role !== "admin") throw forbidden();
      const [c] = await db.select({ bookingId: complaints.bookingId }).from(complaints).where(eq(complaints.id, id));
      if (!c) throw notFound("Dispute not found");
      let row: typeof complaints.$inferSelect | undefined;
      await transition("system", c.bookingId, "system", async (bk, tx, now) => {
        const [open] = await tx.select().from(complaints).where(eq(complaints.id, id)).for("update");
        if (!open?.want || open.decision || bk.status !== "disputed") throw conflict("This dispute has already been decided.");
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

    /** The customer's review of a completed job: once. Updates the service's rating. */
    async review(user: AuthUser, bookingId: string, input: { stars: number; tags: string[]; text: string; photos: string[] }) {
      bookings_.checkPhotos(input.photos);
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
