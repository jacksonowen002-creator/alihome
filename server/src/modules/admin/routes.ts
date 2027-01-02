import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Deps } from "../../deps.js";
import { clientIp, noStore, parse, requireUser } from "../../lib/http.js";
import { normalizeNgPhone } from "../../lib/phone.js";
import type { BookingService } from "../bookings/service.js";
import type { ChatService } from "../chat/service.js";
import { evidence } from "../feedback/routes.js";
import type { FeedbackService } from "../feedback/service.js";
import type { PaymentService } from "../payments/service.js";
import type { ListingService } from "../listings/service.js";
import type { NotificationService } from "../notifications/service.js";
import type { SupportService } from "../support/service.js";
import type { AdminService } from "./service.js";

const id = z.object({ id: z.uuid() });
const text = (max: number) => z.string().trim().min(1).max(max);
/** Documents are images or PDFs sent as data URLs (until file storage exists), up to about 3 MB each. */
const doc = z
  .string()
  .max(4_200_000, "Each document must be under 3 MB")
  .regex(/^data:(image\/(jpeg|png|webp)|application\/pdf);base64,[A-Za-z0-9+/]+=*$/, "Upload a JPG, PNG or PDF");
const phone = z.string().max(20).transform((v, ctx) => normalizeNgPhone(v) ?? (ctx.addIssue({ code: "custom", message: "Enter a valid Nigerian mobile number" }), z.NEVER));
const applicationBody = z.object({
  name: text(80).refine((v) => v.split(/\s+/).length >= 2, "Enter your first and last name"),
  business: text(80),
  phone,
  email: z.string().trim().toLowerCase().max(254).pipe(z.email({ message: "Enter a valid email address" })),
  category: text(60),
  state: text(40),
  city: text(60),
  areas: z.array(text(60)).min(1, "Pick at least one area").max(30),
  experience: text(40),
  documents: z.object({ nin: doc, address: doc }),
});
/** Banner images: site paths, https links or small uploaded images. Links stay on the site. */
const bannerImage = z.string().max(1_500_000).refine((v) => /^\/[\w./-]+$/.test(v) || /^https:\/\/[^\s"'<>]+$/.test(v) || /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(v), "Use an uploaded image");
const settingsBody = z.object({
  states: z.array(z.object({ name: text(40), live: z.boolean(), areas: z.array(text(60)).max(100) })).max(40),
  categories: z.array(z.object({ name: text(60), icon: text(30), live: z.boolean() })).max(40),
  banners: z
    .array(
      z.object({
        id: text(40),
        tag: z.string().trim().max(40),
        title: text(80),
        body: z.string().trim().max(200),
        cta: z.string().trim().max(30),
        href: z.string().max(200).regex(/^\/(?!\/)[\w./?=&%#+-]*$/, "Link to a page on the site, like /services"),
        image: bannerImage,
        status: z.enum(["active", "scheduled", "paused"]),
      }),
    )
    .max(10),
});

/**
 * The admin desk API (milestone 5). Every route needs an admin session (email code sign-in, short session).
 * Lists return everything the desk filters on (it is small for now); changes are recorded in the admin log.
 */
export async function adminRoutes(app: FastifyInstance, deps: Deps, s: { admin: AdminService; bookings: BookingService; feedback: FeedbackService; chat: ChatService; payments: PaymentService; listings: ListingService; support: SupportService; notes: NotificationService }) {
  const { admin, bookings, feedback, chat, payments, listings, support, notes } = s;
  const me = (req: FastifyRequest) => requireUser(req, "admin");

  // Public: the provider application form, and the site settings the desk edits.
  app.post(
    "/v1/provider-applications",
    { bodyLimit: 10 * 1024 * 1024, config: { rateLimit: { max: 5, timeWindow: "1 hour", keyGenerator: (req: FastifyRequest) => `apply:${clientIp(req, deps.config.CLIENT_IP_HEADER)}` } } },
    async (req, reply) => reply.code(201).send({ application: await admin.apply(parse(applicationBody, req.body)) }),
  );
  // The applicant's page asks now and then whether a decision was made.
  app.get(
    "/v1/provider-applications/:id",
    { config: { rateLimit: { max: 120, timeWindow: "1 hour", keyGenerator: (req: FastifyRequest) => `applied:${clientIp(req, deps.config.CLIENT_IP_HEADER)}` } } },
    async (req, reply) => noStore(reply).send({ application: await admin.applicationStatus(parse(id, req.params).id) }),
  );
  // no-cache: what the desk switches on or off shows on the next page load (the server keeps its own copy, so this stays cheap).
  app.get("/v1/catalog/settings", async (_req, reply) => reply.header("cache-control", "no-cache").send({ settings: await admin.getSettings() }));

  app.get("/v1/admin/overview", async (req, reply) => {
    me(req);
    const [overview, counts, log, refunds, stuck] = await Promise.all([admin.overview(), admin.counts(), admin.log(30), payments.refundIssues(), bookings.stuckJobs()]);
    return noStore(reply).send({ ...overview, counts: { ...counts, refunds: refunds.length }, stuck, log });
  });
  app.get("/v1/admin/log", async (req, reply) => (me(req), noStore(reply).send({ log: await admin.log(200) })));

  // People
  app.get("/v1/admin/customers", async (req, reply) => (me(req), noStore(reply).send({ customers: await admin.customers() })));
  app.get("/v1/admin/providers", async (req, reply) => {
    me(req);
    const [providers, applications] = await Promise.all([admin.providers(), admin.applications()]);
    return noStore(reply).send({ providers, applications });
  });
  app.post("/v1/admin/users/:id/status", async (req, reply) => {
    const { status, note } = parse(z.object({ status: z.enum(["active", "blocked", "suspended"]), note: z.string().trim().max(300).optional() }), req.body);
    await admin.setUserStatus(me(req), parse(id, req.params).id, status, note);
    return noStore(reply).send({ ok: true });
  });
  // Opening someone's ID is recorded, like any other action.
  /** One document as a file. Photos are made screen-sized first: applicants send several MB, which a slow connection can't open. */
  app.get("/v1/admin/applications/:id/documents/:kind", async (req, reply) => {
    const a = me(req);
    const { id: appId, kind } = parse(id.extend({ kind: z.enum(["nin", "address"]) }), req.params);
    const { type, body } = await admin.applicationDocument(appId, kind);
    await admin.record(deps.db, a, "application.view", appId, `${await admin.adminName(a)} opened an applicant's ID documents`);
    return noStore(reply).type(type).send(body);
  });
  app.post("/v1/admin/applications/:id/decision", async (req, reply) => {
    const { approve, note } = parse(z.object({ approve: z.boolean(), note: z.string().trim().max(300).optional() }), req.body);
    await admin.decideApplication(me(req), parse(id, req.params).id, approve, note);
    return noStore(reply).send({ ok: true });
  });

  // Bookings and money
  app.get("/v1/admin/bookings", async (req, reply) => (me(req), noStore(reply).send({ items: await bookings.adminList() })));
  app.get("/v1/admin/bookings/:id/messages", async (req, reply) => {
    const a = me(req);
    const b = await bookings.adminGet(parse(id, req.params).id);
    if ((await deps.kv.incr(`chat-view:${a.id}:${b.id}`, 3600)) === 1) await admin.record(deps.db, a, "chat.view", b.id, `${await admin.adminName(a)} read the chat between ${b.customer.name} and ${b.provider.name} (${b.ref})`);
    return noStore(reply).send({ messages: await chat.adminHistory(b.customerId, b.providerId) });
  });
  app.post("/v1/admin/bookings/:id/cancel", async (req, reply) => {
    const a = me(req);
    const { reason } = parse(z.object({ reason: text(300) }), req.body);
    const b = await bookings.adminCancel(parse(id, req.params).id, reason);
    await admin.record(deps.db, a, "booking.cancel", b.id, `${await admin.adminName(a)} cancelled ${b.ref}: ${reason}`);
    return noStore(reply).send({ booking: b });
  });
  app.post("/v1/admin/bookings/:id/release", async (req, reply) => {
    const a = me(req);
    const b = await bookings.adminRelease(parse(id, req.params).id);
    await admin.record(deps.db, a, "booking.release", b.id, `${await admin.adminName(a)} released the payment for ${b.ref}`);
    return noStore(reply).send({ booking: b });
  });
  app.get("/v1/admin/withdrawals", async (req, reply) => (me(req), noStore(reply).send({ withdrawals: await admin.withdrawals() })));
  app.post("/v1/admin/withdrawals/:id", async (req, reply) => {
    const { status, note } = parse(z.object({ status: z.enum(["paid", "rejected"]), note: z.string().trim().max(300).optional() }), req.body);
    await admin.decideWithdrawal(me(req), parse(id, req.params).id, status, note);
    return noStore(reply).send({ ok: true });
  });

  // Complaints, disputes, reviews, flagged messages
  app.get("/v1/admin/complaints", async (req, reply) => (me(req), noStore(reply).send({ complaints: await feedback.adminList() })));
  app.post("/v1/admin/complaints/:id", async (req, reply) => {
    const a = me(req);
    const body = parse(
      z
        .object({ status: z.enum(["open", "investigating", "refund_recorded", "resolved"]).optional(), note: z.string().trim().max(1000).optional(), refund: z.number().int().positive().max(100_000_000).optional() })
        .refine((v) => v.status || v.note || v.refund, "Add a note, a status or a refund"),
      req.body,
    );
    const c = await feedback.adminUpdate(await admin.adminName(a), parse(id, req.params).id, body);
    if (body.status || body.refund) await admin.record(deps.db, a, "complaint.update", c.id, `${await admin.adminName(a)} set complaint ${c.ref} to ${c.status.replace("_", " ")}`);
    return noStore(reply).send({ complaint: c });
  });
  app.post("/v1/admin/complaints/:id/decision", async (req, reply) => {
    const a = me(req);
    const body = parse(z.object({ type: z.enum(["release", "fix", "partial", "full"]), refund: z.number().int().positive().optional(), note: text(500), override: z.boolean().optional() }), req.body);
    const before = await feedback.adminGet(parse(id, req.params).id);
    const c = await feedback.decide(a, before.id, body);
    const early = body.override && !before.dispute?.response ? " before the provider responded (both agreed)" : "";
    await admin.record(deps.db, a, "dispute.decide", c.id, `${await admin.adminName(a)} decided dispute ${c.ref}: ${body.type}${c.refund ? ` (refund ₦${c.refund.toLocaleString("en-NG")})` : ""}${early}`);
    return noStore(reply).send({ complaint: c });
  });
  app.post("/v1/admin/complaints/:id/messages", { bodyLimit: 4 * 1024 * 1024 }, async (req, reply) => {
    const a = me(req);
    const input = parse(z.object({ text: text(1000), photos: evidence }), req.body);
    const name = await admin.adminName(a);
    const c = await feedback.message({ role: "admin", id: a.id, name }, parse(id, req.params).id, input);
    await admin.record(deps.db, a, "dispute.message", c.id, `${name} wrote on dispute ${c.ref}`);
    return noStore(reply).send({ complaint: c });
  });

  // Refunds that the payment provider refused or the sweep gave up on: the customer is still waiting for that money.
  app.get("/v1/admin/refunds", async (req, reply) => (me(req), noStore(reply).send({ refunds: await payments.refundIssues() })));
  app.post("/v1/admin/refunds/:id", async (req, reply) => {
    const a = me(req);
    const { action } = parse(z.object({ action: z.enum(["retry", "done_by_hand"]) }), req.body);
    const p = action === "retry" ? await payments.retryRefund(parse(id, req.params).id) : await payments.refundDoneByHand(parse(id, req.params).id);
    await admin.record(deps.db, a, `refund.${action}`, p.id, `${await admin.adminName(a)} ${action === "retry" ? "sent the refund again" : "marked the refund as done by hand"} (${p.reference})`);
    return noStore(reply).send({ ok: true });
  });

  app.post("/v1/admin/reviews/:id", async (req, reply) => {
    const a = me(req);
    const { hidden } = parse(z.object({ hidden: z.boolean() }), req.body);
    const bookingId = parse(id, req.params).id;
    await feedback.hideReview(bookingId, hidden);
    await admin.record(deps.db, a, hidden ? "review.hide" : "review.show", bookingId, `${await admin.adminName(a)} ${hidden ? "hid" : "showed"} a review`);
    return noStore(reply).send({ ok: true });
  });
  app.get("/v1/admin/flagged-messages", async (req, reply) => (me(req), noStore(reply).send({ messages: await chat.flagged(100) })));

  // Chat monitoring. Opening someone's conversation is written to the admin log (once an hour per admin and chat).
  app.get("/v1/admin/chats", async (req, reply) => {
    me(req);
    const q = parse(z.object({ view: z.enum(["open", "all"]).default("open"), q: z.string().trim().max(80).optional() }), req.query);
    return noStore(reply).send({ chats: await chat.adminThreads({ open: q.view === "open", q: q.q || undefined }) });
  });
  app.get("/v1/admin/chats/:id", async (req, reply) => {
    const a = me(req);
    const c = await chat.adminThread(parse(id, req.params).id);
    if ((await deps.kv.incr(`chat-view:${a.id}:${c.id}`, 3600)) === 1) await admin.record(deps.db, a, "chat.view", c.id, `${await admin.adminName(a)} read the chat between ${c.customer.name} and ${c.provider.name}`);
    return noStore(reply).send({ chat: c });
  });
  app.post("/v1/admin/chats/:id/review", async (req, reply) => {
    const a = me(req);
    const b = parse(z.object({ outcome: z.enum(["ok", "warned"]), who: z.enum(["customer", "provider"]).optional(), note: z.string().trim().max(250).optional() }).refine((v) => v.outcome === "ok" || v.who, "Choose who to warn"), req.body);
    const c = await chat.adminThread(parse(id, req.params).id);
    const who = await admin.adminName(a);
    const person = b.outcome === "warned" ? c[b.who!] : null;
    const text = b.note || "Keep contact details and payments inside Alihome. Payments made outside are not protected, and accounts that ask for them can be suspended.";
    let warnings = 0;
    const sent = await deps.db.transaction(async (tx) => {
      const closed = await chat.reviewFlags(tx, a.id, c.id, b.outcome, person?.id);
      if (person) warnings = await chat.recordWarning(tx, { userId: person.id, adminId: a.id, threadId: c.id, reasons: closed.reasons, note: text });
      await admin.record(tx, a, `chat.${b.outcome}`, c.id, person ? `${who} warned ${b.who} ${person.name} about a chat (warning ${warnings})${b.note ? `: ${b.note}` : ""}` : `${who} checked the chat between ${c.customer.name} and ${c.provider.name}: no problem`);
      return person ? notes.insert(tx, [{ userId: person.id, kind: "complaint", title: "A reminder from Alihome", body: text, href: b.who === "provider" ? "/provider/messages" : "/messages" }]) : [];
    });
    notes.emit(sent);
    return noStore(reply).send({ ok: true, ...(person ? { warnings } : {}) });
  });

  // Who was warned, how often, and whether they were flagged again since.
  app.get("/v1/admin/chat-warnings", async (req, reply) => {
    me(req);
    const q = parse(z.object({ q: z.string().trim().max(80).optional() }), req.query);
    return noStore(reply).send({ people: await chat.warned(q.q || undefined) });
  });
  app.get("/v1/admin/chat-warnings/:id", async (req, reply) => (me(req), noStore(reply).send(await chat.warningsOf(parse(id, req.params).id))));

  // The admin's own watch words: any message with one of them is flagged, in any language.
  app.get("/v1/admin/chat-rules", async (req, reply) => (me(req), noStore(reply).send({ words: await chat.watchWords() })));
  app.put("/v1/admin/chat-rules", async (req, reply) => {
    const a = me(req);
    const b = parse(z.object({ words: z.array(z.string().trim().min(2).max(40)).max(100) }), req.body);
    const words = await chat.setWatchWords(a.id, b.words);
    await admin.record(deps.db, a, "chat.rules", null, `${await admin.adminName(a)} changed the chat watch words (${words.length})`);
    return noStore(reply).send({ words });
  });
  app.post("/v1/admin/chat-rules/recheck", async (req, reply) => {
    const a = me(req);
    const { days } = parse(z.object({ days: z.number().int().min(1).max(90).default(30) }), req.body ?? {});
    const done = await chat.recheck(days);
    await admin.record(deps.db, a, "chat.recheck", null, `${await admin.adminName(a)} checked the last ${days} days of chat again: ${done.flagged} more flagged`);
    return noStore(reply).send(done);
  });

  // Services: new ones wait here; live ones can be taken down.
  app.get("/v1/admin/listings", async (req, reply) => (me(req), noStore(reply).send({ listings: await listings.adminList() })));
  app.post("/v1/admin/listings/:id/decision", async (req, reply) => {
    const a = me(req);
    const { approve, note } = parse(z.object({ approve: z.boolean(), note: z.string().trim().max(300).optional() }), req.body);
    await listings.decide(a, await admin.adminName(a), parse(id, req.params).id, approve, note);
    return noStore(reply).send({ ok: true });
  });

  // Support inbox
  app.get("/v1/admin/tickets", async (req, reply) => (me(req), noStore(reply).send({ tickets: await support.adminList() })));
  app.post("/v1/admin/tickets/:id", async (req, reply) => {
    const a = me(req);
    const input = parse(z.object({ text: text(2000).optional(), open: z.boolean().optional() }).refine((v) => v.text || v.open !== undefined, "Write a reply, or close it"), req.body);
    await support.adminUpdate(a, await admin.adminName(a), parse(id, req.params).id, input);
    return noStore(reply).send({ ok: true });
  });

  // The people who can open this desk
  app.get("/v1/admin/team", async (req, reply) => (me(req), noStore(reply).send({ team: await admin.team() })));
  app.post("/v1/admin/team", async (req, reply) => {
    const a = me(req);
    const input = parse(z.object({ name: text(80).refine((v) => v.length >= 2, "Enter their name"), email: z.string().trim().toLowerCase().max(254).pipe(z.email({ message: "Enter a valid email address" })) }), req.body);
    return noStore(reply).code(201).send({ team: await admin.addAdmin(a, input) });
  });
  app.delete("/v1/admin/team/:id", async (req, reply) => noStore(reply).send({ team: await admin.removeAdmin(me(req), parse(id, req.params).id) }));

  // A message in everyone's notification bell
  app.post("/v1/admin/announcements", async (req, reply) => {
    const a = me(req);
    const input = parse(z.object({ to: z.enum(["customers", "providers"]), title: text(80), body: text(300), href: z.string().max(200).regex(/^\/(?!\/)[\w./?=&%#+-]*$/, "Link to a page on the site, like /services") }), req.body);
    return noStore(reply).code(201).send(await admin.announce(a, input));
  });

  // Site settings
  // The desk edits this copy, so it never comes from a cache: an edit made on an old copy would undo the one before it.
  app.get("/v1/admin/settings", async (req, reply) => {
    me(req);
    return noStore(reply).send({ settings: await admin.savedSettings() });
  });
  app.put("/v1/admin/settings", { bodyLimit: 16 * 1024 * 1024 }, async (req, reply) => noStore(reply).send({ settings: await admin.saveSettings(me(req), parse(settingsBody, req.body)) }));
}
