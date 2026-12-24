import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lte, lt, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Deps } from "../../deps.js";
import { addresses, bookingEvents, bookingReminders, bookings, complaints, listings, payments, reviews, threads, users, type QuotationRow, type RescheduleRow } from "../../db/schema.js";
import { badRequest, conflict, forbidden, HttpError, notFound, tooMany } from "../../lib/errors.js";
import { assertTwoPeople } from "../../lib/same-person.js";
import type { AuthUser } from "../auth/tokens.js";
import type { ChatService, Exec, MessageDTO } from "../chat/service.js";
import { heldPayment, paymentsFor, settle, type PaymentDTO } from "../payments/ledger.js";
import type { Charge } from "../payments/gateway.js";
import type { NotificationKind, NotificationService } from "../notifications/service.js";
import { assertMove, AUTO_RELEASE_DAYS, STALE_DAYS, TABS, type BookingStatus } from "./rules.js";

/** Same shape as the frontend's Booking (src/lib/data/types.ts), plus `ref` and the two people's names. */
export type BookingDTO = {
  id: string;
  ref: string;
  customerId: string;
  providerId: string;
  customer: { id: string; name: string; avatarUrl: string | null };
  provider: { id: string; name: string; avatarUrl: string | null };
  listingSlug: string;
  title: string;
  description: string;
  photos: string[];
  address: { label: string; line: string; short: string };
  area: string;
  date: string;
  status: BookingStatus;
  quotation?: QuotationRow;
  events: { type: string; at: string; note?: string }[];
  payment?: PaymentDTO;
  review?: { stars: number; tags: string[]; text: string; photos: string[]; at: string; hidden?: boolean };
  providerDoneAt?: string;
  /** When held money is released if the customer neither confirms nor disputes (marked done + 3 days). */
  autoReleaseAt?: string;
  payRemindedAt?: string;
  cancelReason?: string;
  /** A new start time one side proposed, waiting for the other. */
  reschedule?: RescheduleRow;
  createdAt: string;
};

/** Ten new requests an hour per customer: plenty for people, a wall for scripts spamming providers. */
const REQUESTS_PER_HOUR = 10;
const OFFERS_PER_HOUR = 20;
/** An offer made in chat to a customer with no saved address: the customer picks one when accepting. */
const ADDRESS_TO_CONFIRM = { label: "", line: "", short: "Address to confirm" };
type QuoteInput = { amount: number; date: string; notes: string; scope?: string; supplies?: string; validHours: 24 | 48 | 168 };
const DAY = 86_400_000;
const first = (name: string) => name.split(" ")[0] ?? name;
const naira = (n: number) => `₦${n.toLocaleString("en-NG")}`;
const REMIND_EVERY_MS = 24 * 3_600_000;
/** What the provider receives when the hold ends: paid, minus refund, minus commission. */
const net = (b: BookingDTO) => (b.payment ? b.payment.amount - (b.payment.refunded ?? 0) - b.payment.commission : 0);
const at = (b: BookingDTO) => `/bookings/${b.id}`;
/** The same words as the frontend (src/lib/policy.ts). */
const ASK_TO_PAY = "Please pay in the Alihome app to book this job. Alihome holds the money until you confirm the work. I can't accept cash or direct transfers.";
const ASK_TO_CONFIRM = "The job is done. Please check the work and confirm it in the Alihome app.";
const CHANNEL: Record<string, "card" | "transfer" | "ussd"> = { card: "card", bank_transfer: "transfer", bank: "transfer", ussd: "ussd" };

type Row = typeof bookings.$inferSelect;
type Ev = { type: string; note?: string };
/** A notification to one side of the booking, written from the booking as it is after the change. */
export type BookingNote = { to: "customer" | "provider"; kind: NotificationKind; title: string; body: string; href: string };
export type Change = {
  events: Ev[];
  messages?: (t: { id: string; customerId: string; providerId: string }, exec: Exec) => Promise<MessageDTO[]>;
  notify?: (b: BookingDTO) => BookingNote[];
  after?: () => void;
};
/** A signed-in person, or the system (the payment provider's webhook, the 3-day release). */
type Actor = AuthUser | "system";

/** Queues work that happens outside the transaction (sending refunds to the payment provider). */
export type RefundQueue = { flushRefunds(): Promise<void> };

export function createBookingService(deps: Deps, chat: ChatService, refunds: RefundQueue, notes: NotificationService) {
  const { db, kv, realtime, files, log } = deps;
  const cust = alias(users, "c");
  const prov = alias(users, "p");

  /** Loads bookings with names and events in two queries, whatever the page size. */
  async function hydrate(exec: Exec, where: ReturnType<typeof and> | undefined, opts: { limit?: number } = {}): Promise<BookingDTO[]> {
    const q = exec
      .select({ b: bookings, slug: listings.slug, c: { id: cust.id, name: cust.name, avatarUrl: cust.avatarUrl }, p: { id: prov.id, name: prov.name, avatarUrl: prov.avatarUrl } })
      .from(bookings)
      .innerJoin(listings, eq(listings.id, bookings.listingId))
      .innerJoin(cust, eq(cust.id, bookings.customerId))
      .innerJoin(prov, eq(prov.id, bookings.providerId))
      .where(where)
      .orderBy(desc(bookings.createdAt));
    const rows = await (opts.limit ? q.limit(opts.limit) : q);
    if (!rows.length) return [];
    const ids = rows.map((r) => r.b.id);
    const evs = await exec.select().from(bookingEvents).where(inArray(bookingEvents.bookingId, ids)).orderBy(asc(bookingEvents.at), asc(bookingEvents.seq));
    const pays = await paymentsFor(exec, ids);
    const revs = await exec.select().from(reviews).where(inArray(reviews.bookingId, ids));
    return rows.map(({ b, slug, c, p }) => ({
      id: b.id,
      ref: b.ref,
      customerId: b.customerId,
      providerId: b.providerId,
      customer: c,
      provider: p,
      listingSlug: slug,
      title: b.title,
      description: b.description,
      photos: b.photos,
      address: b.address,
      area: b.area,
      date: b.date.toISOString(),
      status: b.status,
      ...(b.quotation ? { quotation: b.quotation } : {}),
      events: evs.filter((e) => e.bookingId === b.id).map((e) => ({ type: e.type, at: e.at.toISOString(), ...(e.note ? { note: e.note } : {}) })),
      ...(pays.has(b.id) ? { payment: pays.get(b.id)! } : {}),
      ...reviewOf(revs.find((r) => r.bookingId === b.id)),
      ...(b.providerDoneAt ? { providerDoneAt: b.providerDoneAt.toISOString() } : {}),
      ...(b.providerDoneAt && pays.get(b.id)?.status === "held" ? { autoReleaseAt: new Date(b.providerDoneAt.getTime() + AUTO_RELEASE_DAYS * DAY).toISOString() } : {}),
      ...(b.payRemindedAt ? { payRemindedAt: b.payRemindedAt.toISOString() } : {}),
      ...(b.cancelReason ? { cancelReason: b.cancelReason } : {}),
      ...(b.reschedule ? { reschedule: b.reschedule } : {}),
      createdAt: b.createdAt.toISOString(),
    }));
  }

  const reviewOf = (r?: typeof reviews.$inferSelect) =>
    r ? { review: { stars: r.stars, tags: r.tags, text: r.text, photos: r.photos, at: r.createdAt.toISOString(), ...(r.hidden ? { hidden: true } : {}) } } : {};

  const mine = (user: AuthUser) => (user.role === "provider" ? eq(bookings.providerId, user.id) : eq(bookings.customerId, user.id));

  /** Pushes the new state to both people's devices (every tab and phone they're signed in on). */
  function publish(b: BookingDTO, msgs: MessageDTO[]) {
    chat.announce({ customerId: b.customerId, providerId: b.providerId }, msgs);
    realtime.toUsers([b.customerId, b.providerId], "booking:updated", b);
  }

  /**
   * Runs one change on a booking: row-locked, ownership-checked, recorded in the timeline, and committed
   * together with its chat messages. Someone who isn't on the booking gets 404, like a booking that doesn't exist.
   */
  async function change(actor: Actor, id: string, side: "customer" | "provider" | "system", fn: (b: Row, tx: Exec, now: Date) => Promise<Change>) {
    if (actor === "system" ? side !== "system" : actor.role !== side) throw forbidden();
    let msgs: MessageDTO[] = [];
    let after: (() => void) | undefined;
    let changed = true;
    let sent: Awaited<ReturnType<NotificationService["insert"]>> = [];
    const dto = await db.transaction(async (tx) => {
      const [b] = await tx.select().from(bookings).where(actor === "system" ? eq(bookings.id, id) : and(eq(bookings.id, id), mine(actor))).for("update");
      if (!b) throw notFound("Booking not found");
      const now = new Date();
      const c = await fn(b, tx, now);
      if (c.events.length) await tx.insert(bookingEvents).values(c.events.map((e) => ({ bookingId: id, type: e.type, note: e.note, actorId: actor === "system" ? null : actor.id, at: now })));
      if (c.messages) {
        const t = await chat.ensureThread(tx, b.customerId, b.providerId, b.id);
        msgs = await c.messages(t, tx);
      }
      after = c.after;
      changed = c.events.length > 0 || !!c.messages;
      const after_ = (await hydrate(tx, eq(bookings.id, id)))[0]!;
      if (c.notify) sent = await notes.insert(tx, c.notify(after_).map(({ to, ...n }) => ({ ...n, userId: to === "customer" ? after_.customerId : after_.providerId })));
      return after_;
    });
    if (changed) publish(dto, msgs);
    notes.emit(sent);
    after?.();
    return dto;
  }

  /** Sends queued refunds now instead of waiting for the next sweep. Failures are retried by the sweep. */
  const kickRefunds = () => void refunds.flushRefunds().catch((err) => log.error({ err }, "Refund flush failed"));

  /** Posts a message from one side of the booking, in the same transaction as the change. */
  const say = (from: string, body: string, bookingId: string, now: Date) => async (t: { id: string; customerId: string; providerId: string }, ex: Exec) => [await chat.insertAs(ex, t, from, { kind: "text", body, bookingId }, now)];

  /** Both sides' notifications when held money is released to the provider. */
  const released =
    (by: "customer" | "auto" | "admin") =>
    (d: BookingDTO): BookingNote[] => [
      { to: "provider", kind: "payout", title: `+${naira(net(d))} released`, body: `${d.title} for ${d.customer.name}. Your 90% is in your wallet.`, href: "/provider/payouts" },
      {
        to: "customer",
        kind: "payment",
        title: by === "customer" ? "Payment released" : by === "auto" ? "Payment released automatically" : "Payment released by Alihome",
        body: by === "customer" ? `You confirmed ${d.title}. ${naira(d.payment?.amount ?? 0)} was released to ${d.provider.name}.` : `${d.title} was marked done and not disputed.`,
        href: at(d),
      },
    ];

  /** "Sat 20 Dec, 09:00" in Lagos, for messages. */
  const lagos = (d: string | Date) => new Date(d).toLocaleString("en-GB", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  /** The provider takes new requests, and works on that weekday (Lagos time; no days saved means every day). */
  function checkAvailable(p: typeof users.$inferSelect, date: Date) {
    if (!p.available) throw conflict(`${first(p.name)} isn't taking new jobs right now. Try another provider.`);
    const day = new Date(date.getTime() + 3_600_000).getUTCDay();
    if (p.prefs.days && p.prefs.days[(day + 6) % 7] === false) throw badRequest(`${first(p.name)} doesn't work on ${["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"][day]}. Pick another day.`);
  }

  /** The official quotation stored on a booking (numbered, dated, pending the customer's answer). */
  async function buildQuotation(tx: Exec, q: QuoteInput, description: string, now: Date): Promise<QuotationRow> {
    const start = new Date(q.date);
    if (start.getTime() <= now.getTime() || start.getTime() > now.getTime() + 180 * DAY) throw badRequest("Pick a start date in the next 6 months");
    const [{ n }] = (await tx.execute<{ n: string }>(sql`select nextval('quotation_ref_seq') as n`)).rows as [{ n: string }];
    return {
      ref: `AH-QT-${n}`,
      amount: q.amount,
      scope: q.scope?.trim() || description.split(/[.\n]/)[0]!.slice(0, 200),
      notes: q.notes.trim(),
      supplies: q.supplies?.trim() || "Provided by the provider",
      date: start.toISOString(),
      validHours: q.validHours,
      sentAt: now.toISOString(),
      status: "pending",
    };
  }

  return {
    /** For the complaints module: the same locked, recorded, notified change. */
    transition: change,
    kickRefunds,

    async get(user: AuthUser, id: string) {
      const [b] = await hydrate(db, and(eq(bookings.id, id), mine(user)));
      if (!b) throw notFound("Booking not found");
      return b;
    },

    /** Newest first, 20 a page. Page with `before` (the createdAt of the last booking you have). */
    async list(user: AuthUser, tab: keyof typeof TABS, before?: string, limit = 20) {
      const where = and(mine(user), inArray(bookings.status, [...TABS[tab]]), before ? lt(bookings.createdAt, new Date(before)) : undefined);
      const items = await hydrate(db, where, { limit });
      return { items, next: items.length === limit ? items.at(-1)!.createdAt : null };
    },

    /** A customer asks a provider for a quotation: creates the booking, opens the conversation and posts the request in it. */
    async request(user: AuthUser, input: { listingSlug: string; description: string; photos: string[]; addressId: string; date: string }) {
      if (user.role !== "customer") throw forbidden("Only customers request quotations");
      const date = new Date(input.date);
      if (date.getTime() < Date.now() - 3_600_000 || date.getTime() > Date.now() + 180 * DAY) throw badRequest("Pick a date in the next 6 months");

      const me = await db.query.users.findFirst({ where: eq(users.id, user.id), columns: { status: true } });
      if (me?.status !== "active") throw new HttpError(403, "blocked", "Your account can't make new requests. Contact Alihome support.");
      const listing = await db.query.listings.findFirst({ where: eq(listings.slug, input.listingSlug) });
      const provider = listing && (await db.query.users.findFirst({ where: eq(users.id, listing.providerId) }));
      if (!listing?.live || provider?.status !== "active") throw notFound("This service isn't available");
      await assertTwoPeople(db, user.id, provider.id);
      checkAvailable(provider, date);
      const address = await db.query.addresses.findFirst({ where: and(eq(addresses.id, input.addressId), eq(addresses.userId, user.id)) });
      if (!address) throw badRequest("Choose one of your saved addresses");
      if ((await kv.incr(`rl:booking:${user.id}`, 3600)) > REQUESTS_PER_HOUR) throw tooMany("You've sent a lot of requests. Try again in an hour.", 3600);
      await files.claim(user.id, input.photos);

      let msgs: MessageDTO[] = [];
      let sent: Awaited<ReturnType<NotificationService["insert"]>> = [];
      const dto = await db.transaction(async (tx) => {
        const [b] = await tx
          .insert(bookings)
          .values({ customerId: user.id, providerId: listing.providerId, listingId: listing.id, title: listing.title, description: input.description, photos: input.photos, address: { label: address.label, line: address.line, short: address.short }, area: address.area, date })
          .returning();
        await tx.insert(bookingEvents).values({ bookingId: b!.id, type: "requested", actorId: user.id });
        const t = await chat.ensureThread(tx, user.id, listing.providerId, b!.id);
        msgs = [await chat.insertAs(tx, t, user.id, { kind: "text", body: `Hi ${first(provider.name)}, ${input.description}`, bookingId: b!.id })];
        for (const src of input.photos.slice(0, 2)) msgs.push(await chat.insertAs(tx, t, user.id, { kind: "image", attachmentUrl: src, bookingId: b!.id }));
        const d = (await hydrate(tx, eq(bookings.id, b!.id)))[0]!;
        sent = await notes.insert(tx, [{ userId: d.providerId, kind: "request", title: `New request from ${d.customer.name}`, body: `${d.title} · ${d.address.short}${d.photos.length ? ` · ${d.photos.length} photos` : ""}`, href: `/provider/requests?id=${d.id}` }]);
        return d;
      });
      publish(dto, msgs);
      notes.emit(sent);
      return dto;
    },

    /**
     * A provider makes an offer from a chat, without a request first: creates the booking already quoted, with the
     * quotation card in the conversation. Accepting and paying it works exactly like a requested job. The address is the
     * customer's primary one; a customer with none picks it when accepting.
     */
    async offer(user: AuthUser, input: QuoteInput & { threadId: string; listingSlug?: string; description?: string }) {
      if (user.role !== "provider") throw forbidden("Only providers send offers");
      const t = await db.query.threads.findFirst({ where: and(eq(threads.id, input.threadId), eq(threads.providerId, user.id)) });
      if (!t) throw notFound("Conversation not found");
      const customer = await db.query.users.findFirst({ where: eq(users.id, t.customerId), columns: { status: true, name: true } });
      if (customer?.status !== "active") throw new HttpError(409, "conflict", "This customer can't receive offers right now.");
      await assertTwoPeople(db, t.customerId, user.id);
      const mine_ = await db.query.listings.findMany({ where: and(eq(listings.providerId, user.id), eq(listings.live, true)), orderBy: asc(listings.createdAt) });
      const listing = input.listingSlug ? mine_.find((l) => l.slug === input.listingSlug) : mine_[0];
      if (!listing) throw badRequest(input.listingSlug ? "Choose one of your live services" : "You need a live service to send offers");
      const addr = await db.query.addresses.findFirst({ where: eq(addresses.userId, t.customerId), orderBy: [desc(addresses.primary), desc(addresses.createdAt)] });
      if ((await kv.incr(`rl:offer:${user.id}`, 3600)) > OFFERS_PER_HOUR) throw tooMany("You've sent a lot of offers. Try again in an hour.", 3600);

      let msgs: MessageDTO[] = [];
      let sent: Awaited<ReturnType<NotificationService["insert"]>> = [];
      const dto = await db.transaction(async (tx) => {
        const now = new Date();
        const description = input.description?.trim() || input.scope?.trim() || input.notes.trim() || listing.title;
        const quotation = await buildQuotation(tx, input, description, now);
        const [b] = await tx
          .insert(bookings)
          .values({ customerId: t.customerId, providerId: user.id, listingId: listing.id, title: listing.title, description, address: addr ? { label: addr.label, line: addr.line, short: addr.short } : ADDRESS_TO_CONFIRM, area: addr?.area ?? "", date: new Date(quotation.date), status: "quoted", quotation })
          .returning();
        await tx.insert(bookingEvents).values({ bookingId: b!.id, type: "quoted", actorId: user.id, note: "Offer sent in chat" });
        const th = await chat.ensureThread(tx, t.customerId, user.id, b!.id);
        msgs = [await chat.insertAs(tx, th, user.id, { kind: "quote", bookingId: b!.id }, now)];
        const d = (await hydrate(tx, eq(bookings.id, b!.id)))[0]!;
        sent = await notes.insert(tx, [{ userId: d.customerId, kind: "quote", title: `${first(d.provider.name)} sent you an offer`, body: `${d.title} · ${naira(quotation.amount)} · valid for ${quotation.validHours} hours`, href: at(d) }]);
        return d;
      });
      publish(dto, msgs);
      notes.emit(sent);
      return dto;
    },

    /** requested → quoted, or a new price while the last one is unanswered or expired. The provider's official price; the amount is the only number the customer will be charged. */
    sendQuotation(user: AuthUser, id: string, q: QuoteInput) {
      return change(user, id, "provider", async (b, tx, now) => {
        assertMove(b.status, "quoted");
        const revised = b.status === "quoted";
        const quotation = await buildQuotation(tx, q, b.description, now);
        await tx.update(bookings).set({ status: "quoted", quotation, updatedAt: now }).where(eq(bookings.id, id));
        return {
          events: [{ type: "quoted", ...(revised ? { note: "Quotation updated" } : {}) }],
          messages: async (t, ex) => [await chat.insertAs(ex, t, user.id, { kind: "quote", bookingId: id }, now)],
          notify: (d) => [{ to: "customer", kind: "quote", title: `${first(d.provider.name)} ${revised ? "updated your" : "sent a"} quotation`, body: `${d.title} · ${naira(q.amount)} · valid for ${q.validHours} hours`, href: at(d) }],
        };
      });
    },

    /** quoted → awaiting_payment (accept) or declined. An expired quotation answers 410. */
    respond(user: AuthUser, id: string, accept: boolean, addressId?: string, quotationRef?: string) {
      return change(user, id, "customer", async (b, tx, now) => {
        const q = b.quotation;
        if (!q || q.status !== "pending") throw new HttpError(409, "conflict", "There's no quotation waiting for an answer.");
        // The provider may have sent a new price while this one was on screen: never accept an amount nobody saw.
        if (quotationRef && quotationRef !== q.ref) throw conflict("The provider just updated this quotation. Check the new price first.");
        assertMove(b.status, accept ? "awaiting_payment" : "declined");
        if (accept && new Date(q.sentAt).getTime() + q.validHours * 3_600_000 < now.getTime()) throw new HttpError(410, "expired", "This quotation has expired. Ask the provider for a new one.");
        // An offer made in chat may still need the customer's address (or the customer picks a different one).
        let place: { address: typeof ADDRESS_TO_CONFIRM; area: string } | undefined;
        if (accept && (addressId || !b.area)) {
          const a = addressId && (await tx.query.addresses.findFirst({ where: and(eq(addresses.id, addressId), eq(addresses.userId, user.id)) }));
          if (!a) throw new HttpError(400, "address_required", "Choose the address for this job.");
          place = { address: { label: a.label, line: a.line, short: a.short }, area: a.area };
        }
        const quotation: QuotationRow = { ...q, status: accept ? "accepted" : "declined" };
        await tx.update(bookings).set({ status: accept ? "awaiting_payment" : "declined", quotation, ...(accept ? { date: new Date(q.date) } : {}), ...place, updatedAt: now }).where(eq(bookings.id, id));
        const text = accept ? `I've accepted quotation ${q.ref} (${naira(q.amount)}). I'll pay in Alihome.` : `I've declined quotation ${q.ref}, thank you.`;
        return {
          events: [{ type: accept ? "accepted" : "declined" }],
          messages: say(user.id, text, id, now),
          notify: (d) =>
            accept
              ? [
                  { to: "provider", kind: "booking", title: `${d.customer.name} accepted your quote`, body: `${d.title} · ${naira(q.amount)} · waiting for payment`, href: "/provider/jobs?tab=pay" },
                  { to: "customer", kind: "payment", title: "Pay to book your job", body: `Pay ${naira(q.amount)} for ${d.title}. Alihome holds it until you confirm the job is done.`, href: `/checkout?booking=${d.id}` },
                ]
              : [{ to: "provider", kind: "booking", title: `${d.customer.name} declined your quote`, body: `${d.title} · ${naira(q.amount)}`, href: `/provider/requests?id=${d.id}` }],
        };
      });
    },

    /** The provider can't take a request. */
    decline(user: AuthUser, id: string, reason?: string) {
      return change(user, id, "provider", async (b, tx, now) => {
        // Providers decline new requests only; a quotation already sent is answered by the customer.
        if (b.status !== "requested") throw new HttpError(409, "conflict", "Only a new request can be declined.");
        await tx.update(bookings).set({ status: "declined", updatedAt: now }).where(eq(bookings.id, id));
        return {
          events: [{ type: "declined", note: reason?.trim() || "Provider unavailable" }],
          notify: (d) => [{ to: "customer", kind: "booking", title: `${first(d.provider.name)} can't take this job`, body: `${d.title} · try another verified provider.`, href: "/services" }],
        };
      });
    },

    /**
     * Either side cancels before the job starts. A paid (scheduled) booking is refunded in full. A provider who
     * can't take a new request declines it instead.
     */
    cancel(user: AuthUser, id: string, reason: string) {
      const side = user.role === "provider" ? "provider" : "customer";
      return change(user, id, side, async (b, tx, now) => {
        if (side === "provider" && b.status === "requested") throw conflict("Decline this request instead.");
        // The state machine lets a dispute decision cancel or reopen a disputed job; the two sides themselves can't.
        if (b.status === "disputed") throw conflict("This job is in dispute. Our team decides what happens with the payment.");
        assertMove(b.status, "cancelled");
        const quotation = b.quotation?.status === "pending" ? { ...b.quotation, status: "declined" as const } : b.quotation;
        await tx.update(bookings).set({ status: "cancelled", cancelReason: reason.trim(), quotation, reschedule: null, updatedAt: now }).where(eq(bookings.id, id));
        const events: Ev[] = [{ type: "cancelled", note: `${side === "provider" ? "By the provider: " : ""}${reason.trim()}`.slice(0, 300) }];
        const p = b.status === "scheduled" ? await heldPayment(tx, id) : undefined;
        if (b.status === "scheduled" && !p) throw new Error(`Scheduled booking ${b.ref} has no held payment`);
        if (p) events.push(...(await settle(tx, b, p, p.amount, now)));
        return {
          events,
          ...(p ? { after: kickRefunds } : {}),
          notify: (d) => [
            side === "customer"
              ? { to: "provider", kind: "booking", title: `${d.customer.name} cancelled a booking`, body: `${d.title} · ${reason.trim()}`, href: "/provider/jobs" }
              : { to: "customer", kind: "booking", title: `${first(d.provider.name)} cancelled your booking`, body: `${d.title} · ${reason.trim()}${p ? " · You get all your money back." : ""}`, href: at(d) },
            ...(p ? [{ to: "customer" as const, kind: "payment" as const, title: `Refund of ${naira(p.amount)}`, body: `${d.title} · the refund goes back to the card or account you paid with.`, href: at(d) }] : []),
          ],
        };
      });
    },

    /** scheduled → in_progress. Only a paid booking can start (the state machine guarantees the money is held). */
    start(user: AuthUser, id: string) {
      return change(user, id, "provider", async (b, tx, now) => {
        // Not from a dispute: starting it again would go around the decision, and the payment would release by itself.
        if (b.status === "disputed") throw conflict("This job is in dispute. Wait for the decision.");
        assertMove(b.status, "in_progress");
        await tx.update(bookings).set({ status: "in_progress", reschedule: null, updatedAt: now }).where(eq(bookings.id, id));
        return { events: [{ type: "on_the_way" }, { type: "started" }], notify: (d) => [{ to: "customer", kind: "booking", title: "Job started", body: `${first(d.provider.name)} started your ${d.title}.`, href: at(d) }] };
      });
    },

    /** One side asks to move a booked job. Nothing changes until the other side accepts. */
    reschedule(user: AuthUser, id: string, input: { date: string; note: string }) {
      const side = user.role === "provider" ? "provider" : "customer";
      return change(user, id, side, async (b, tx, now) => {
        if (b.status !== "scheduled") throw conflict("Only a booked job that hasn't started can be moved.");
        const to = new Date(input.date);
        if (to.getTime() <= now.getTime() || to.getTime() > now.getTime() + 180 * DAY) throw badRequest("Pick a time in the next 6 months");
        if (to.getTime() === b.date.getTime()) throw badRequest("That's the time it's already booked for");
        if ((await kv.incr(`rl:reschedule:${id}:${side}`, 86_400)) > 5) throw tooMany("You've proposed several times today. Agree on a time in the chat first.", 86_400);
        await tx.update(bookings).set({ reschedule: { by: side, date: to.toISOString(), note: input.note, at: now.toISOString() }, updatedAt: now }).where(eq(bookings.id, id));
        return {
          events: [{ type: "reschedule", note: `New time proposed: ${lagos(to)}` }],
          notify: (d) => [
            side === "provider"
              ? { to: "customer", kind: "booking", title: `${first(d.provider.name)} asks to move your job`, body: `${d.title} · to ${lagos(to)}${input.note ? ` · ${input.note}` : ""}. Accept or keep the booked time.`, href: at(d) }
              : { to: "provider", kind: "booking", title: `${d.customer.name} asks to move a job`, body: `${d.title} · to ${lagos(to)}${input.note ? ` · ${input.note}` : ""}. Accept or keep the booked time.`, href: `/provider/requests?id=${d.id}` },
          ],
        };
      });
    },

    answerReschedule(user: AuthUser, id: string, accept: boolean) {
      const side = user.role === "provider" ? "provider" : "customer";
      return change(user, id, side, async (b, tx, now) => {
        const r = b.reschedule;
        if (!r || b.status !== "scheduled") throw conflict("There's no new time waiting for an answer.");
        const own = r.by === side;
        if (own && accept) throw conflict("The other side has to accept the new time.");
        const to = new Date(r.date);
        if (accept && to <= now) throw new HttpError(410, "expired", "That time has passed. Propose another one.");
        await tx.update(bookings).set({ reschedule: null, ...(accept ? { date: to } : {}), updatedAt: now }).where(eq(bookings.id, id));
        const other = side === "provider" ? ("customer" as const) : ("provider" as const);
        return {
          events: [{ type: "reschedule", note: accept ? `Moved to ${lagos(to)}` : own ? "New time withdrawn" : "Booked time kept" }],
          notify: (d) =>
            own
              ? []
              : [{ to: other, kind: "booking", title: accept ? "New time accepted" : "The booked time stays", body: `${d.title} · ${lagos(d.date)}`, href: other === "customer" ? at(d) : `/provider/requests?id=${d.id}` }],
        };
      });
    },

    /** The provider marks the job done: the 3-day clock to confirm or dispute starts. Not a status change. */
    markDone(user: AuthUser, id: string) {
      return change(user, id, "provider", async (b, tx, now) => {
        if (b.status !== "in_progress" || b.providerDoneAt) throw conflict("Only a job in progress can be marked done, once.");
        await tx.update(bookings).set({ providerDoneAt: now, payRemindedAt: null, updatedAt: now }).where(eq(bookings.id, id));
        return {
          events: [{ type: "provider_done" }],
          messages: say(user.id, ASK_TO_CONFIRM, id, now),
          notify: (d) => [
            { to: "customer", kind: "booking", title: `${first(d.provider.name)} marked the job done`, body: `Check the work. Confirm to release ${naira(d.payment?.amount ?? 0)}, or open a dispute within ${AUTO_RELEASE_DAYS} days. After that it is released automatically.`, href: at(d) },
          ],
        };
      });
    },

    /** in_progress → completed by the customer: the held money is released (10% commission, 90% to the provider). */
    confirm(user: AuthUser, id: string) {
      return change(user, id, "customer", async (b, tx, now) => {
        assertMove(b.status, "completed");
        const p = await heldPayment(tx, id);
        if (!p) throw conflict("There's no held payment on this booking.");
        await tx.update(bookings).set({ status: "completed", updatedAt: now }).where(eq(bookings.id, id));
        // Confirming during a dispute closes it: the customer is happy after all.
        if (b.status === "disputed") {
          await tx
            .update(complaints)
            .set({ status: "resolved", decision: { type: "release", refund: 0, note: "The customer confirmed the work and closed the dispute.", at: now.toISOString(), by: "customer" } })
            .where(and(eq(complaints.bookingId, id), isNotNull(complaints.want), isNull(complaints.decision)));
        }
        return { events: [{ type: "confirmed" }, ...(await settle(tx, b, p, 0, now))], notify: released("customer") };
      });
    },

    /** The provider asks the customer to pay (quote accepted) or to confirm (marked done). Once every 24 hours. */
    remind(user: AuthUser, id: string) {
      return change(user, id, "provider", async (b, tx, now) => {
        const due = b.status === "awaiting_payment";
        if (!due && !(b.status === "in_progress" && b.providerDoneAt)) throw conflict("There's nothing to remind the customer about.");
        if (b.payRemindedAt && now.getTime() - b.payRemindedAt.getTime() < REMIND_EVERY_MS) {
          throw tooMany("You can send one reminder a day.", Math.ceil((b.payRemindedAt.getTime() + REMIND_EVERY_MS - now.getTime()) / 1000));
        }
        await tx.update(bookings).set({ payRemindedAt: now, updatedAt: now }).where(eq(bookings.id, id));
        return {
          events: [],
          messages: say(user.id, due ? ASK_TO_PAY : ASK_TO_CONFIRM, id, now),
          notify: (d) => [
            due
              ? { to: "customer", kind: "payment", title: "Payment reminder", body: `Pay ${naira(d.quotation?.amount ?? 0)} in Alihome to book ${d.title}. Never pay in cash.`, href: `/checkout?booking=${d.id}` }
              : { to: "customer", kind: "booking", title: "Confirm your job", body: `${d.title} is marked done. Confirm it, or open a dispute if you're not happy.`, href: at(d) },
          ],
        };
      });
    },

    /**
     * The payment provider confirmed a charge (webhook or verification; both may arrive, in any order, more than once).
     * awaiting_payment → scheduled with the money held. A charge for a booking that no longer needs it
     * (paid twice, or after cancelling) is refunded in full. Returns false when there was nothing to do.
     */
    async markPaid(charge: Charge) {
      const [ref] = await db.select({ bookingId: payments.bookingId }).from(payments).where(eq(payments.reference, charge.reference));
      if (!ref) {
        log.warn({ reference: charge.reference }, "Charge for an unknown reference");
        return false;
      }
      let done = false;
      await change("system", ref.bookingId, "system", async (b, tx, now) => {
        const [p] = await tx.select().from(payments).where(eq(payments.reference, charge.reference)).for("update");
        if (!p || p.status !== "initialized" || charge.status !== "success") return { events: [] };
        if (charge.currency !== "NGN" || charge.amount !== p.amount * 100) {
          log.error({ reference: p.reference, expected: p.amount * 100, got: charge.amount, currency: charge.currency }, "Charge amount mismatch: not marking paid");
          return { events: [] };
        }
        const paidAt = charge.paid_at ? new Date(charge.paid_at) : now;
        const channel = CHANNEL[charge.channel ?? ""] ?? p.channel;
        const gatewayTx = charge.id != null ? String(charge.id).slice(0, 40) : null;
        done = true;
        if (b.status !== "awaiting_payment") {
          log.warn({ reference: p.reference, booking: b.ref, status: b.status }, "Charge for a booking that no longer needs it: refunding in full");
          await tx.update(payments).set({ status: "refunded", duplicate: true, paidAt, channel, gatewayTx, refunded: p.amount, commission: 0, settledAt: now, refundState: "pending" }).where(eq(payments.id, p.id));
          return { events: [], after: kickRefunds };
        }
        await tx.update(payments).set({ status: "held", paidAt, channel, gatewayTx }).where(eq(payments.id, p.id));
        await tx.update(bookings).set({ status: "scheduled", payRemindedAt: null, updatedAt: now }).where(eq(bookings.id, b.id));
        return {
          events: [{ type: "paid" }],
          messages: say(b.customerId, `I've paid ${naira(p.amount)} in Alihome for ${b.ref}. Alihome holds it until the job is done.`, b.id, now),
          notify: (d) => [
            { to: "customer", kind: "payment", title: "Payment received", body: `Your job with ${d.provider.name} is booked. Alihome holds ${naira(p.amount)} until you confirm the work.`, href: at(d) },
            { to: "provider", kind: "payment", title: `${d.customer.name} paid, job booked`, body: `${d.title} · ${naira(p.amount)} is held by Alihome and released when the customer confirms, or ${AUTO_RELEASE_DAYS} days after you mark the job done.`, href: "/provider/jobs" },
          ],
        };
      });
      return done;
    },

    /**
     * Closes what nobody finished: requests without an answer, quotations long expired, accepted quotations never
     * paid (a payment that still arrives is refunded by markPaid). Run by the sweep.
     */
    async expireStale(now = new Date()) {
      const cutoff = new Date(now.getTime() - STALE_DAYS * DAY);
      const due = await db
        .select({ id: bookings.id })
        .from(bookings)
        .where(and(inArray(bookings.status, ["requested", "quoted", "awaiting_payment"]), lte(bookings.updatedAt, cutoff)))
        .limit(100);
      let count = 0;
      for (const { id } of due) {
        try {
          await change("system", id, "system", async (b, tx, t) => {
            const q = b.quotation;
            if (b.updatedAt > cutoff || !["requested", "quoted", "awaiting_payment"].includes(b.status)) return { events: [] };
            if (b.status === "quoted" && q && new Date(q.sentAt).getTime() + q.validHours * 3_600_000 > now.getTime()) return { events: [] };
            const unpaid = b.status === "awaiting_payment";
            const why = unpaid ? `Not paid within ${STALE_DAYS} days` : b.status === "quoted" ? "The quotation expired without an answer" : `No answer within ${STALE_DAYS} days`;
            await tx
              .update(bookings)
              .set({ status: unpaid ? "cancelled" : "declined", ...(unpaid ? { cancelReason: why } : {}), ...(q?.status === "pending" ? { quotation: { ...q, status: "declined" as const } } : {}), updatedAt: t })
              .where(eq(bookings.id, id));
            count++;
            return {
              events: [{ type: unpaid ? "cancelled" : "declined", note: why }],
              notify: (d) => [
                { to: "customer", kind: "booking", title: `${d.title} was closed`, body: `${why}. You can send a new request any time.`, href: b.status === "requested" ? "/services" : at(d) },
                { to: "provider", kind: "booking", title: `${d.ref} was closed`, body: `${d.title} for ${d.customer.name}. ${why}.`, href: "/provider/jobs" },
              ],
            };
          });
        } catch (err) {
          if (!(err instanceof HttpError)) log.error({ err, booking: id }, "Closing a stale booking failed");
        }
      }
      return count;
    },

    /**
     * Automatic reminders, each sent once per booking (and per date, for jobs that moved): the job tomorrow and soon,
     * a request or quotation waiting for an answer, a payment waiting, a job not started, not finished or not confirmed.
     * Only "starts soon" may arrive at night; the rest wait for 08:00-21:00 in Lagos. Run by the sweep.
     */
    async remindDue(now = new Date()) {
      const HOUR = 3_600_000;
      const ago = (h: number) => new Date(now.getTime() - h * HOUR);
      const ahead = (h: number) => new Date(now.getTime() + h * HOUR);
      const hour = (now.getUTCHours() + 1) % 24;
      const daytime = hour >= 8 && hour < 21;
      const time = (d: string | Date) => new Date(d).toLocaleString("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", minute: "2-digit" });
      const day = (d: Date) => Math.floor((d.getTime() + HOUR) / DAY);
      const expires = (b: Row) => (b.quotation ? new Date(b.quotation.sentAt).getTime() + b.quotation.validHours * HOUR : 0);
      type Rule = { key: (b: Row) => string; night?: boolean; where: ReturnType<typeof and>; still: (b: Row) => boolean; notify: (d: BookingDTO) => BookingNote[] };
      const rules: Rule[] = [
        {
          key: (b) => `soon:${b.date.toISOString()}`,
          night: true,
          where: and(eq(bookings.status, "scheduled"), gt(bookings.date, now), lte(bookings.date, ahead(2))),
          still: (b) => b.status === "scheduled" && b.date > now && b.date <= ahead(2),
          notify: (d) => [
            { to: "customer", kind: "booking", title: `${first(d.provider.name)} comes at ${time(d.date)}`, body: `${d.title} at ${d.address.short}. Message ${first(d.provider.name)} in Alihome if anything changed.`, href: at(d) },
            { to: "provider", kind: "booking", title: `Job at ${time(d.date)}`, body: `${d.title} for ${d.customer.name}, ${d.address.short}. Press Start job when you begin.`, href: `/provider/requests?id=${d.id}` },
          ],
        },
        {
          key: (b) => `tomorrow:${b.date.toISOString()}`,
          where: and(eq(bookings.status, "scheduled"), gt(bookings.date, ahead(2)), lte(bookings.date, ahead(36))),
          still: (b) => b.status === "scheduled" && b.date > ahead(2) && day(b.date) === day(now) + 1,
          notify: (d) => [
            { to: "customer", kind: "booking", title: "Your job is tomorrow", body: `${d.title} with ${d.provider.name}, ${lagos(d.date)}.`, href: at(d) },
            { to: "provider", kind: "booking", title: "You have a job tomorrow", body: `${d.title} for ${d.customer.name}, ${lagos(d.date)}, ${d.address.short}.`, href: `/provider/requests?id=${d.id}` },
          ],
        },
        {
          key: () => "answer",
          where: and(eq(bookings.status, "requested"), lte(bookings.createdAt, ago(3))),
          still: (b) => b.status === "requested",
          notify: (d) => [{ to: "provider", kind: "request", title: `${first(d.customer.name)} is waiting for your quote`, body: `${d.title}, ${d.address.short}. Customers often pick the first provider who answers.`, href: `/provider/requests?id=${d.id}` }],
        },
        {
          // Every quotation lasts at least 24 hours, so twelve hours before the end always includes some daytime.
          key: (b) => `expiring:${b.quotation?.ref ?? ""}`,
          where: and(eq(bookings.status, "quoted"), sql`(${bookings.quotation}->>'sentAt')::timestamptz + make_interval(hours => (${bookings.quotation}->>'validHours')::int) between ${now.toISOString()}::timestamptz and ${ahead(12).toISOString()}::timestamptz`),
          still: (b) => b.status === "quoted" && b.quotation?.status === "pending" && expires(b) > now.getTime(),
          notify: (d) => [{ to: "customer", kind: "quote", title: "Your quotation ends soon", body: `${naira(d.quotation!.amount)} from ${d.provider.name} for ${d.title} is valid until ${lagos(new Date(new Date(d.quotation!.sentAt).getTime() + d.quotation!.validHours * HOUR))}.`, href: `/bookings/${d.id}/quotation` }],
        },
        {
          key: () => "pay",
          where: and(eq(bookings.status, "awaiting_payment"), lte(bookings.updatedAt, ago(6))),
          still: (b) => b.status === "awaiting_payment",
          notify: (d) => [{ to: "customer", kind: "payment", title: "Pay to keep your booking", body: `${d.title} isn't booked until you pay ${naira(d.quotation?.amount ?? 0)} in Alihome. We hold it until the job is done.`, href: `/checkout?booking=${d.id}` }],
        },
        {
          key: () => "pay-last",
          where: and(eq(bookings.status, "awaiting_payment"), lte(bookings.updatedAt, ago((STALE_DAYS - 1) * 24))),
          still: (b) => b.status === "awaiting_payment",
          notify: (d) => [{ to: "customer", kind: "payment", title: "Last day to pay", body: `${d.title} with ${d.provider.name} closes tomorrow if it isn't paid.`, href: `/checkout?booking=${d.id}` }],
        },
        {
          key: (b) => `not-started:${b.date.toISOString()}`,
          where: and(eq(bookings.status, "scheduled"), lte(bookings.date, ago(2))),
          still: (b) => b.status === "scheduled" && b.date <= ago(2),
          notify: (d) => [{ to: "provider", kind: "booking", title: "Did this job start?", body: `${d.title} for ${d.customer.name} was set for ${lagos(d.date)}. Press Start job, or agree a new time.`, href: `/provider/requests?id=${d.id}` }],
        },
        {
          key: () => "mark-done",
          where: and(eq(bookings.status, "in_progress"), isNull(bookings.providerDoneAt), lte(bookings.updatedAt, ago(24))),
          still: (b) => b.status === "in_progress" && !b.providerDoneAt,
          notify: (d) => [{ to: "provider", kind: "booking", title: "Finished this job?", body: `Mark ${d.title} for ${d.customer.name} as done. Your payment is released after the customer confirms, or ${AUTO_RELEASE_DAYS} days later.`, href: `/provider/requests?id=${d.id}` }],
        },
        {
          key: (b) => `confirm:${b.providerDoneAt?.toISOString() ?? ""}`,
          where: and(eq(bookings.status, "in_progress"), lte(bookings.providerDoneAt, ago((AUTO_RELEASE_DAYS - 1) * 24))),
          still: (b) => b.status === "in_progress" && !!b.providerDoneAt,
          notify: (d) => [{ to: "customer", kind: "booking", title: "One day left to check the work", body: `${naira(d.payment?.amount ?? 0)} for ${d.title} goes to ${d.provider.name} ${d.autoReleaseAt ? lagos(d.autoReleaseAt) : "tomorrow"}. Confirm it, or open a dispute if something is wrong.`, href: at(d) }],
        },
      ];
      let sent = 0;
      for (const r of rules) {
        if (!r.night && !daytime) continue;
        const due = (await db.select().from(bookings).where(r.where).orderBy(asc(bookings.updatedAt)).limit(2000)).filter(r.still);
        if (!due.length) continue;
        const had = await db.select({ id: bookingReminders.bookingId, key: bookingReminders.key }).from(bookingReminders).where(inArray(bookingReminders.bookingId, due.map((b) => b.id)));
        for (const { id } of due.filter((b) => !had.some((h) => h.id === b.id && h.key === r.key(b)))) {
          try {
            await change("system", id, "system", async (b, tx) => {
              if (!r.still(b)) return { events: [] };
              const [claimed] = await tx.insert(bookingReminders).values({ bookingId: id, key: r.key(b) }).onConflictDoNothing().returning();
              if (!claimed) return { events: [] };
              sent++;
              return { events: [], notify: r.notify };
            });
          } catch (err) {
            log.error({ err, booking: id }, "A reminder failed");
          }
        }
      }
      return sent;
    },

    /* ---------- admin desk (milestone 5) ---------- */

    /** Every booking, newest first (the admin desk filters and searches them). */
    adminList(limit = 500) {
      return hydrate(db, undefined, { limit });
    },

    async adminGet(id: string) {
      const [b] = await hydrate(db, eq(bookings.id, id));
      if (!b) throw notFound("Booking not found");
      return b;
    },

    /** The admin cancels a booking before the job starts. A paid (scheduled) booking is refunded in full. */
    adminCancel(id: string, reason: string) {
      return change("system", id, "system", async (b, tx, now) => {
        // A disputed job's money is held: it ends only through the dispute decision (which settles it).
        if (b.status === "disputed") throw conflict("This job is in dispute. Decide the dispute instead: a full refund cancels it.");
        assertMove(b.status, "cancelled");
        const why = reason.trim();
        const quotation = b.quotation?.status === "pending" ? { ...b.quotation, status: "declined" as const } : b.quotation;
        await tx.update(bookings).set({ status: "cancelled", cancelReason: why, quotation, reschedule: null, updatedAt: now }).where(eq(bookings.id, id));
        const events: Ev[] = [{ type: "cancelled", note: `By Alihome: ${why}`.slice(0, 300) }];
        const p = b.status === "scheduled" ? await heldPayment(tx, id) : undefined;
        if (b.status === "scheduled" && !p) throw new Error(`Scheduled booking ${b.ref} has no held payment`);
        if (p) events.push(...(await settle(tx, b, p, p.amount, now)));
        return {
          events,
          ...(p ? { after: kickRefunds } : {}),
          notify: (d) => [
            { to: "customer", kind: "booking", title: `${d.ref} was cancelled by Alihome`, body: `${why}${p ? ` · ${naira(p.amount)} will be refunded.` : ""}`, href: at(d) },
            { to: "provider", kind: "booking", title: `${d.ref} was cancelled by Alihome`, body: why, href: "/provider/jobs" },
          ],
        };
      });
    },

    /** Paid jobs that started over a week ago and were never marked done: the money is stuck until someone acts. */
    async stuckJobs(now = new Date()) {
      const rows = await db
        .select({ id: bookings.id, ref: bookings.ref, title: bookings.title, since: bookings.updatedAt })
        .from(bookings)
        .where(and(eq(bookings.status, "in_progress"), isNull(bookings.providerDoneAt), lte(bookings.updatedAt, new Date(now.getTime() - STALE_DAYS * DAY))))
        .orderBy(asc(bookings.updatedAt))
        .limit(50);
      return rows.map((r) => ({ ...r, since: r.since.toISOString() }));
    },

    /** The admin releases held money early: the provider marked the job done and the customer hasn't answered. */
    adminRelease(id: string) {
      return change("system", id, "system", async (b, tx, now) => {
        if (b.status !== "in_progress" || !b.providerDoneAt) throw conflict("Only a job the provider marked done can be released.");
        const p = await heldPayment(tx, id);
        if (!p) throw conflict("There's no held payment on this booking.");
        await tx.update(bookings).set({ status: "completed", updatedAt: now }).where(eq(bookings.id, id));
        return { events: [{ type: "confirmed", note: "Released by Alihome" }, ...(await settle(tx, b, p, 0, now))], notify: released("admin") };
      });
    },

    /**
     * Releases held money for jobs marked done ${AUTO_RELEASE_DAYS} days ago that the customer neither confirmed
     * nor disputed. Run by the sweep; safe to run twice or on several servers at once (each booking is re-checked under its lock).
     */
    async releaseDue(now = new Date()) {
      const cutoff = new Date(now.getTime() - AUTO_RELEASE_DAYS * DAY);
      const due = await db.select({ id: bookings.id }).from(bookings).where(and(eq(bookings.status, "in_progress"), lte(bookings.providerDoneAt, cutoff))).limit(100);
      let count = 0;
      for (const { id } of due) {
        try {
          await change("system", id, "system", async (b, tx, now) => {
            if (b.status !== "in_progress" || !b.providerDoneAt || b.providerDoneAt > cutoff) throw conflict("No longer due");
            const p = await heldPayment(tx, id);
            if (!p) throw conflict("No held payment");
            await tx.update(bookings).set({ status: "completed", updatedAt: now }).where(eq(bookings.id, id));
            return { events: [{ type: "confirmed", note: "Released automatically" }, ...(await settle(tx, b, p, 0, now))], notify: released("auto") };
          });
          count++;
        } catch (err) {
          if (!(err instanceof HttpError)) log.error({ err, booking: id }, "Auto-release failed");
        }
      }
      return count;
    },
  };
}
export type BookingService = ReturnType<typeof createBookingService>;
