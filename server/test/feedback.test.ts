import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { fakePaystack, PAYSTACK_KEY } from "./fake-paystack.js";
import { createProvider, next, resetDb, sql, startServer } from "./helpers.js";

type Server = Awaited<ReturnType<typeof startServer>>;
type Person = Awaited<ReturnType<Server["signIn"]>>;
let s: Server;
let ada: Person;
let emeka: Person;
let ps: Awaited<ReturnType<typeof fakePaystack>>;
const admin = { id: randomUUID(), role: "admin" as const, exp: 0 };

const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

beforeAll(async () => {
  ps = await fakePaystack();
});
afterAll(() => ps.close());

beforeEach(async () => {
  await resetDb();
  ps.txs.clear();
  ps.refunds.length = 0;
  s = await startServer({ PAYSTACK_SECRET_KEY: PAYSTACK_KEY, PAYSTACK_BASE_URL: ps.url });
  await createProvider();
  ada = await s.signIn("08034127790", "customer", "Ada Okafor");
  emeka = await s.signIn("08125560193", "provider");
  await sql("insert into listings (slug, provider_id, title, category, live, status, reviewed_at) values ('deep-home-cleaning', $1, 'Deep home cleaning', 'Cleaning', true, 'live', now())", [emeka.user.id]);
});
afterEach(() => s.close());

const act = (id: string, what: string, token: string, body: unknown = {}) => s.call("POST", `/v1/bookings/${id}/${what}`, { token, body });
const get = async (id: string, token = ada.token) => (await s.call("GET", `/v1/bookings/${id}`, { token })).body.booking;

/** A ₦45,000 booking taken as far as `stage`: paid (scheduled), started (in_progress) or done (marked done). */
async function booking(stage: "paid" | "started" | "done" | "completed", customer = ada) {
  const a = await s.call("POST", "/v1/me/addresses", { token: customer.token, body: { label: "Home", line: "14 Admiralty Way, Lekki", short: "Lekki Phase 1", area: "Lekki" } });
  const b = (await s.call("POST", "/v1/bookings", { token: customer.token, body: { listingSlug: "deep-home-cleaning", description: "3-bedroom flat, kitchen needs degreasing.", addressId: a.body.addresses[0].id, date: inDays(3) } })).body.booking;
  await act(b.id, "quotation", emeka.token, { amount: 45000, date: inDays(4), notes: "Two cleaners.", validHours: 48 });
  await act(b.id, "quotation/respond", customer.token, { accept: true });
  const { reference } = (await s.call("POST", "/v1/payments/initialize", { token: customer.token, body: { bookingId: b.id, email: "ada@example.com" } })).body;
  const w = ps.signed("charge.success", { reference, status: "success", amount: 4_500_000, currency: "NGN", channel: "card" });
  await s.call("POST", "/v1/webhooks/paystack", { body: w.body, headers: { "x-paystack-signature": w.signature } });
  if (stage !== "paid") await act(b.id, "start", emeka.token);
  if (stage === "done" || stage === "completed") await act(b.id, "done", emeka.token);
  if (stage === "completed") await act(b.id, "confirm", customer.token);
  return b as { id: string; ref: string };
}

const complain = (bookingId: string, body: Record<string, unknown> = {}, token = ada.token) =>
  s.call("POST", "/v1/complaints", { token, body: { bookingId, reason: "Poor quality", details: "The kitchen was not degreased at all.", ...body } });
const notes = async (token: string) => (await s.call("GET", "/v1/notifications", { token })).body;

describe("disputes", () => {
  it("holds the money while disputed, takes the provider's side, and settles a partial refund", async () => {
    const b = await booking("done");
    const d = await complain(b.id, { want: "partial" });
    expect(d.status).toBe(201);
    expect(d.body.complaint).toMatchObject({ status: "open", dispute: { want: "partial" } });
    expect(d.body.complaint.ref).toMatch(/^AH-CP-\d+$/);
    expect((await get(b.id)).status).toBe("disputed");
    // Neither side can end the dispute by cancelling or starting the job again: the held money would be stuck or released.
    for (const [path, token] of [["cancel", ada.token], ["cancel", emeka.token], ["start", emeka.token], ["done", emeka.token]] as const) {
      expect((await s.call("POST", `/v1/bookings/${b.id}/${path}`, { token, body: path === "cancel" ? { reason: "Changed my mind" } : {} })).status).toBe(409);
    }
    expect((await get(b.id)).status).toBe("disputed");

    // The 3-day release doesn't touch a disputed job.
    await sql("update bookings set provider_done_at = now() - interval '5 days' where id = $1", [b.id]);
    expect(await s.bookings.releaseDue()).toBe(0);

    expect((await notes(emeka.token)).items[0]).toMatchObject({ kind: "complaint", title: "Ada Okafor opened a dispute" });
    const mine = (await s.call("GET", "/v1/complaints", { token: emeka.token })).body.complaints;
    expect(mine.map((c: { id: string }) => c.id)).toEqual([d.body.complaint.id]);

    const id = d.body.complaint.id;
    const r = await s.call("POST", `/v1/complaints/${id}/response`, { token: emeka.token, body: { text: "We degreased the kitchen; photos attached later." } });
    expect(r.body.complaint.dispute.response.text).toContain("degreased");
    expect((await s.call("POST", `/v1/complaints/${id}/response`, { token: emeka.token, body: { text: "Trying to answer twice here." } })).status).toBe(409);
    expect((await notes(ada.token)).items[0].title).toBe("The provider responded");

    await expect(s.feedback.decide(admin, id, { type: "partial", refund: 45000, note: "Too much" })).rejects.toMatchObject({ status: 400 });
    const c = await s.feedback.decide(admin, id, { type: "partial", refund: 15000, note: "Kitchen redone by the customer." });
    expect(c).toMatchObject({ status: "resolved", refund: 15000, dispute: { decision: { type: "partial", refund: 15000, by: "admin" } } });
    const x = await get(b.id);
    expect(x).toMatchObject({ status: "completed", payment: { status: "released", refunded: 15000, commission: 3000 } });
    expect(x.events.slice(-2).map((e: { type: string }) => e.type)).toEqual(["refunded", "released"]);
    expect((await s.call("GET", "/v1/provider/wallet", { token: emeka.token })).body.available).toBe(27000);
    await s.payments.flushRefunds();
    expect(ps.refunds.map((r) => r.amount)).toEqual([1_500_000]);
    await expect(s.feedback.decide(admin, id, { type: "release", note: "Again" })).rejects.toMatchObject({ status: 409 });
  });

  it("decides a full refund, or sends the provider back to fix it with the money still held", async () => {
    const one = await booking("started");
    const d1 = (await complain(one.id, { want: "full" })).body.complaint;
    await s.feedback.decide(admin, d1.id, { type: "full", note: "No-show.", override: true });
    expect(await get(one.id)).toMatchObject({ status: "cancelled", payment: { status: "refunded", refunded: 45000 } });

    const two = await booking("done");
    const d2 = (await complain(two.id, { want: "fix" })).body.complaint;
    await s.feedback.decide(admin, d2.id, { type: "fix", note: "Provider returns on Saturday.", override: true });
    let x = await get(two.id);
    expect(x).toMatchObject({ status: "in_progress", payment: { status: "held" } });
    expect(x.providerDoneAt).toBeUndefined();
    expect(x.events.at(-1).type).toBe("fix_agreed");
    // The job carries on as normal, and a new dispute can be opened if needed.
    await act(two.id, "done", emeka.token);
    x = (await act(two.id, "confirm", ada.token)).body.booking;
    expect(x).toMatchObject({ status: "completed", payment: { status: "released" } });

    await expect(s.feedback.decide({ ...admin, role: "customer" as never }, d2.id, { type: "release", note: "x" })).rejects.toMatchObject({ status: 403 });
  });

  it("closes the dispute when the customer confirms after all", async () => {
    const b = await booking("done");
    const d = (await complain(b.id, { want: "fix" })).body.complaint;
    expect((await act(b.id, "confirm", ada.token)).body.booking.status).toBe("completed");
    const [c] = (await s.call("GET", "/v1/complaints", { token: ada.token })).body.complaints;
    expect(c).toMatchObject({ id: d.id, status: "resolved", dispute: { decision: { type: "release", by: "customer" } } });
  });

  it("opens disputes only on paid jobs in progress, one at a time, by the booking's customer", async () => {
    const b = await booking("paid");
    expect((await complain(b.id, { want: "full" })).status).toBe(409); // not started: cancel for a refund instead
    await act(b.id, "start", emeka.token);
    expect((await complain(b.id, { want: "full" })).status).toBe(201);
    expect((await complain(b.id, { want: "partial" })).status).toBe(409);

    const eve = await s.signIn("08055550000", "customer", "Eve");
    expect((await complain(b.id, {}, eve.token)).status).toBe(404);
    expect((await complain(b.id, {}, emeka.token)).status).toBe(403);
    await createProvider("+2348099990000", "Other Provider");
    const other = await s.signIn("08099990000", "provider");
    const id = (await s.call("GET", "/v1/complaints", { token: ada.token })).body.complaints[0].id;
    expect((await s.call("POST", `/v1/complaints/${id}/response`, { token: other.token, body: { text: "Not my job at all, sorry." } })).status).toBe(404);
  });

  it("takes plain complaints on any booking without touching it, a few a day", async () => {
    const b = await booking("paid");
    const c = await complain(b.id);
    expect(c.body.complaint).not.toHaveProperty("dispute");
    expect((await get(b.id)).status).toBe("scheduled");
    expect((await s.call("GET", "/v1/complaints", { token: emeka.token })).body.complaints).toEqual([]); // support handles it, not the provider
    for (let i = 0; i < 4; i++) await complain(b.id);
    expect((await complain(b.id)).status).toBe(429);
  });
});

describe("reviews", () => {
  it("reviews a completed job once and updates the service's rating", async () => {
    const b = await booking("done");
    const review = (id: string, stars: number, token = ada.token) => act(id, "review", token, { stars, tags: ["On time"], text: "Spotless kitchen, thank you." });
    expect((await review(b.id, 4)).status).toBe(409); // not completed yet
    await act(b.id, "confirm", ada.token);
    const r = await review(b.id, 4);
    expect(r.status).toBe(201);
    expect(r.body.booking.review).toMatchObject({ stars: 4, tags: ["On time"] });
    expect((await review(b.id, 5)).status).toBe(409);
    expect((await review(b.id, 6)).status).toBe(400);

    const catalog = async () => (await s.call("GET", "/v1/catalog/listings")).body.listings[0];
    expect(await catalog()).toMatchObject({ rating: 4, reviews: 1 }); // now cached
    const two = await booking("completed");
    await review(two.id, 5);
    expect(await catalog()).toMatchObject({ rating: 4.5, reviews: 2 }); // the review refreshed the cache
    const pub = (await s.call("GET", "/v1/catalog/listings/deep-home-cleaning/reviews")).body.reviews;
    expect(pub).toHaveLength(2);
    expect(pub[0]).toMatchObject({ by: "Ada O.", stars: 5 });
    expect(pub[0]).not.toHaveProperty("customerId");
    expect((await notes(emeka.token)).items[0]).toMatchObject({ kind: "review", title: "New 5-star review" });
  });
});

describe("notifications", () => {
  it("notifies each side live, and keeps each account's bell private", async () => {
    const sock = await s.socket(ada.token);
    const live = next<{ kind: string; title: string }>(sock, "notification:new");
    await booking("paid");
    expect(await live).toMatchObject({ kind: "quote", title: "Emeka sent a quotation" });
    sock.close();

    const mine = await notes(ada.token);
    expect(mine.items.map((n: { title: string }) => n.title)).toEqual(["Payment received", "Pay to book your job", "Emeka sent a quotation"]);
    expect(mine.unread).toBe(3);
    const pro = await notes(emeka.token);
    expect(pro.items.map((n: { title: string }) => n.title)).toEqual(["Ada Okafor paid, job booked", "Ada Okafor accepted your quote", "New request from Ada Okafor"]);

    const first = mine.items[0].id;
    expect((await s.call("POST", `/v1/notifications/${first}/read`, { token: emeka.token })).status).toBe(404);
    expect((await s.call("POST", `/v1/notifications/${first}/read`, { token: ada.token })).status).toBe(204);
    expect((await notes(ada.token)).unread).toBe(2);
    await s.call("POST", "/v1/notifications/read-all", { token: ada.token });
    expect((await notes(ada.token)).unread).toBe(0);
    expect((await notes(emeka.token)).unread).toBe(3);
  });
});
