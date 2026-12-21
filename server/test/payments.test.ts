import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadConfig } from "../src/config.js";
import { fakePaystack, PAYSTACK_KEY } from "./fake-paystack.js";
import { createProvider, next, resetDb, sql, startServer } from "./helpers.js";

type Server = Awaited<ReturnType<typeof startServer>>;
type Person = Awaited<ReturnType<Server["signIn"]>>;
let s: Server;
let ada: Person;
let emeka: Person;
let ps: Awaited<ReturnType<typeof fakePaystack>>;

const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
const types = (b: { events: { type: string }[] }) => b.events.map((e) => e.type);

beforeAll(async () => {
  ps = await fakePaystack();
});
afterAll(() => ps.close());

beforeEach(async () => {
  await resetDb();
  ps.txs.clear();
  ps.refunds.length = 0;
  ps.state.failRefunds = false;
  s = await startServer({ PAYSTACK_SECRET_KEY: PAYSTACK_KEY, PAYSTACK_BASE_URL: ps.url });
  await createProvider();
  ada = await s.signIn("08034127790", "customer", "Ada Okafor");
  emeka = await s.signIn("08125560193", "provider");
  await sql("insert into listings (slug, provider_id, title, category, live, status, reviewed_at) values ('deep-home-cleaning', $1, 'Deep home cleaning', 'Cleaning', true, 'live', now())", [emeka.user.id]);
});
afterEach(() => s.close());

/** A booking with an accepted ₦45,000 quotation, waiting for payment. */
async function accepted(customer = ada) {
  const a = await s.call("POST", "/v1/me/addresses", { token: customer.token, body: { label: "Home", line: "14 Admiralty Way, Lekki", short: "Lekki Phase 1", area: "Lekki" } });
  const addressId = a.body.addresses[0].id;
  const b = (await s.call("POST", "/v1/bookings", { token: customer.token, body: { listingSlug: "deep-home-cleaning", description: "3-bedroom flat, kitchen needs degreasing.", addressId, date: inDays(3) } })).body.booking;
  await s.call("POST", `/v1/bookings/${b.id}/quotation`, { token: emeka.token, body: { amount: 45000, date: inDays(4), notes: "Two cleaners.", validHours: 48 } });
  const r = await s.call("POST", `/v1/bookings/${b.id}/quotation/respond`, { token: customer.token, body: { accept: true } });
  expect(r.body.booking.status).toBe("awaiting_payment");
  return r.body.booking as { id: string; ref: string };
}

const checkout = (bookingId: string, token = ada.token, body: Record<string, unknown> = { email: "ada@example.com" }) =>
  s.call("POST", "/v1/payments/initialize", { token, body: { bookingId, channel: "card", ...body } });
const webhook = (w: { body: unknown; signature: string }) => s.call("POST", "/v1/webhooks/paystack", { body: w.body, headers: { "x-paystack-signature": w.signature } });
const charge = (reference: string, amount = 4_500_000, extra: Record<string, unknown> = {}) =>
  ps.signed("charge.success", { reference, status: "success", amount, currency: "NGN", channel: "card", paid_at: new Date().toISOString(), ...extra });
const get = async (id: string, token = ada.token) => (await s.call("GET", `/v1/bookings/${id}`, { token })).body.booking;
const act = (id: string, what: string, token: string, body: unknown = {}) => s.call("POST", `/v1/bookings/${id}/${what}`, { token, body });

/** Pays a booking through the webhook and returns the reference. */
async function paid(id: string) {
  const { reference } = (await checkout(id)).body;
  ps.pay(reference);
  expect((await webhook(charge(reference))).status).toBe(200);
  return reference as string;
}

describe("pay → hold → start → done → confirm → wallet", () => {
  it("runs the whole paid job, and the provider's 90% lands in the wallet", async () => {
    const b = await accepted();

    // Paystack needs an email for the receipt; the first one given is kept on the account.
    expect((await checkout(b.id, ada.token, {})).body.error.code).toBe("email_required");
    const init = await checkout(b.id);
    expect(init.status).toBe(200);
    expect(init.body).toMatchObject({ authorizationUrl: expect.stringContaining(init.body.reference), amount: 45000 });
    expect(init.body.reference).toMatch(/^AH-PY-[0-9A-F]{16}$/);
    // The amount sent to Paystack comes from the quotation, in kobo.
    expect(ps.txs.get(init.body.reference)).toMatchObject({ amount: 4_500_000, email: "ada@example.com", channels: ["card"] });
    expect((await sql("select email from users where id = $1", [ada.user.id]))[0].email).toBe("ada@example.com");
    expect((await get(b.id)).status).toBe("awaiting_payment");

    const proSock = await s.socket(emeka.token);
    const live = next<{ status: string }>(proSock, "booking:updated");
    ps.pay(init.body.reference);
    expect((await webhook(charge(init.body.reference))).status).toBe(200);
    expect((await live).status).toBe("scheduled");
    proSock.close();

    let x = await get(b.id);
    expect(x).toMatchObject({ status: "scheduled", payment: { ref: init.body.reference, amount: 45000, commission: 4500, status: "held", method: "card" } });
    // The webhook and the return page both arrive, in any order, maybe more than once: one payment, one event.
    await webhook(charge(init.body.reference));
    expect((await s.call("GET", `/v1/payments/verify/${init.body.reference}`, { token: ada.token })).body.booking.status).toBe("scheduled");
    expect(types(await get(b.id)).filter((t) => t === "paid")).toHaveLength(1);

    let wallet = (await s.call("GET", "/v1/provider/wallet", { token: emeka.token })).body;
    expect(wallet).toMatchObject({ available: 0, pending: 0, held: 40500, monthEarned: 0, transactions: [] });

    expect((await act(b.id, "start", emeka.token)).body.booking.status).toBe("in_progress");
    x = (await act(b.id, "done", emeka.token)).body.booking;
    expect(x.providerDoneAt).toBeTruthy();
    expect(new Date(x.autoReleaseAt).getTime() - new Date(x.providerDoneAt).getTime()).toBe(3 * 86_400_000);

    x = (await act(b.id, "confirm", ada.token)).body.booking;
    expect(x).toMatchObject({ status: "completed", payment: { status: "released", commission: 4500 } });
    expect(types(x)).toEqual(["requested", "quoted", "accepted", "paid", "on_the_way", "started", "provider_done", "confirmed", "released"]);

    wallet = (await s.call("GET", "/v1/provider/wallet", { token: emeka.token })).body;
    expect(wallet).toMatchObject({ available: 40500, held: 0, monthEarned: 40500 });
    expect(wallet.transactions).toMatchObject([{ kind: "earning", amount: 40500, gross: 45000, commission: 4500, ref: b.ref, status: "credited", title: "Deep home cleaning · Ada O." }]);
  });

  it("verifies on return from Paystack when the webhook hasn't arrived", async () => {
    const b = await accepted();
    const { reference } = (await checkout(b.id)).body;
    // Not paid yet: nothing changes.
    expect((await s.call("GET", `/v1/payments/verify/${reference}`, { token: ada.token })).body.booking.status).toBe("awaiting_payment");
    ps.pay(reference, "bank_transfer");
    const r = await s.call("GET", `/v1/payments/verify/${reference}`, { token: ada.token });
    expect(r.body.booking).toMatchObject({ status: "scheduled", payment: { method: "transfer", status: "held" } });

    const eve = await s.signIn("08055550000", "customer", "Eve");
    expect((await s.call("GET", `/v1/payments/verify/${reference}`, { token: eve.token })).status).toBe(404);
  });
});

describe("the webhook trusts only Paystack's signature and our own numbers", () => {
  it("rejects bad signatures, and ignores wrong amounts and unknown references", async () => {
    const b = await accepted();
    const { reference } = (await checkout(b.id)).body;

    expect((await webhook({ ...charge(reference), signature: "00".repeat(64) })).status).toBe(401);
    expect((await webhook(ps.signed("charge.success", { reference, status: "success", amount: 4_500_000, currency: "NGN" }, "sk_test_someoneelseskey000000000000"))).status).toBe(401);
    expect((await s.call("POST", "/v1/webhooks/paystack", { body: charge(reference).body })).status).toBe(401);
    expect((await get(b.id)).status).toBe("awaiting_payment");

    // Correctly signed, but not what we asked Paystack to charge: never marked paid.
    expect((await webhook(charge(reference, 100))).status).toBe(200);
    expect((await webhook(charge(reference, 4_500_000, { currency: "USD" }))).status).toBe(200);
    expect((await webhook(charge(reference, 4_500_000, { status: "failed" }))).status).toBe(200);
    expect((await webhook(charge("AH-PY-0000000000000000"))).status).toBe(200);
    expect((await get(b.id)).status).toBe("awaiting_payment");
  });

  it("refunds a second payment for the same booking instead of holding it", async () => {
    const b = await accepted();
    const one = (await checkout(b.id)).body.reference;
    const two = (await checkout(b.id)).body.reference;
    await Promise.all([webhook(charge(one)), webhook(charge(two))]);
    const x = await get(b.id);
    expect(x.status).toBe("scheduled");
    expect(types(x).filter((t) => t === "paid")).toHaveLength(1);
    const rows = await sql("select status, duplicate from payments where booking_id = $1 order by status", [b.id]);
    expect(rows).toEqual([{ status: "held", duplicate: false }, { status: "refunded", duplicate: true }]);
    // The webhook already queued it; several sweeps at once still send it once.
    await Promise.all([s.payments.flushRefunds(), s.payments.flushRefunds(), s.payments.flushRefunds()]);
    expect(ps.refunds).toEqual([{ transaction: x.payment.ref === one ? two : one, amount: 4_500_000 }]);
  });
});

describe("refunds", () => {
  it("cancelling a paid booking refunds it in full through Paystack", async () => {
    const b = await accepted();
    const reference = await paid(b.id);
    const x = (await act(b.id, "cancel", ada.token, { reason: "Travelling that week" })).body.booking;
    expect(x).toMatchObject({ status: "cancelled", payment: { status: "refunded", refunded: 45000 } });
    expect(types(x).slice(-2)).toEqual(["cancelled", "refunded"]);
    // The cancel sends it by itself, in the background; a second flush then sends nothing.
    await vi.waitFor(async () => expect((await sql("select refund_state from payments where reference = $1", [reference]))[0].refund_state).toBe("sent"));
    await s.payments.flushRefunds();
    expect(ps.refunds).toEqual([{ transaction: reference, amount: 4_500_000 }]);

    await webhook(ps.signed("refund.processed", { transaction_reference: reference, status: "processed" }));
    expect((await sql("select refund_state from payments where reference = $1", [reference]))[0].refund_state).toBe("processed");
    expect((await s.call("GET", "/v1/provider/wallet", { token: emeka.token })).body).toMatchObject({ available: 0, held: 0 });
  });

  it("retries a refund Paystack didn't accept", async () => {
    const b = await accepted();
    const reference = await paid(b.id);
    ps.state.failRefunds = true;
    await act(b.id, "cancel", ada.token, { reason: "Travelling that week" });
    // The cancel starts sending it by itself; wait for that try to fail.
    await vi.waitFor(async () => {
      await s.payments.flushRefunds();
      expect((await sql("select refund_state, refund_attempts from payments where reference = $1", [reference]))[0]).toMatchObject({ refund_state: "pending" });
    });
    ps.state.failRefunds = false;
    // Several sweeps at once (two servers, or a cancel and the timer) still send it once.
    await Promise.all(Array.from({ length: 5 }, () => s.payments.flushRefunds()));
    expect(ps.refunds).toEqual([{ transaction: reference, amount: 4_500_000 }]);
    expect((await sql("select refund_state from payments where reference = $1", [reference]))[0].refund_state).toBe("sent");
  });

  it("refunds a payment that arrives after the customer cancelled", async () => {
    const b = await accepted();
    const { reference } = (await checkout(b.id)).body;
    await act(b.id, "cancel", ada.token, { reason: "Found someone closer" });
    await webhook(charge(reference));
    expect((await get(b.id)).status).toBe("cancelled");
    await s.payments.flushRefunds();
    expect(ps.refunds).toEqual([{ transaction: reference, amount: 4_500_000 }]);
  });
});

describe("automatic release", () => {
  it("releases 3 days after the job was marked done, once", async () => {
    const b = await accepted();
    await paid(b.id);
    await act(b.id, "start", emeka.token);
    await act(b.id, "done", emeka.token);

    await sql("update bookings set provider_done_at = now() - interval '2 days' where id = $1", [b.id]);
    expect(await s.bookings.releaseDue()).toBe(0);
    await sql("update bookings set provider_done_at = now() - interval '3 days 1 minute' where id = $1", [b.id]);
    const [n1, n2] = await Promise.all([s.bookings.releaseDue(), s.bookings.releaseDue()]);
    expect(n1 + n2).toBe(1);
    const x = await get(b.id);
    expect(x).toMatchObject({ status: "completed", payment: { status: "released" } });
    expect(x.events.slice(-2)).toMatchObject([{ type: "confirmed", note: "Released automatically" }, { type: "released" }]);
    expect((await s.call("GET", "/v1/provider/wallet", { token: emeka.token })).body.available).toBe(40500);
  });

  it("credits the wallet once when the customer confirms while the sweep runs", async () => {
    const b = await accepted();
    await paid(b.id);
    await act(b.id, "start", emeka.token);
    await act(b.id, "done", emeka.token);
    await sql("update bookings set provider_done_at = now() - interval '4 days' where id = $1", [b.id]);
    await Promise.all([act(b.id, "confirm", ada.token), s.bookings.releaseDue()]);
    expect(await sql("select amount from wallet_entries where booking_id = $1", [b.id])).toEqual([{ amount: 40500 }]);
  });
});

describe("rules", () => {
  it("only lets the right person take each step, in order", async () => {
    const b = await accepted();
    expect((await act(b.id, "start", emeka.token)).status).toBe(409); // not paid
    expect((await act(b.id, "confirm", ada.token)).status).toBe(409);
    expect((await act(b.id, "start", ada.token)).status).toBe(403);

    // The provider can nudge for payment once a day; it posts the policy text in the chat.
    expect((await act(b.id, "remind-payment", emeka.token)).status).toBe(200);
    expect((await act(b.id, "remind-payment", emeka.token)).status).toBe(429);
    const t = (await s.call("GET", "/v1/threads", { token: ada.token })).body.threads[0];
    expect(t.last.text).toContain("Please pay in the Alihome app");

    const eve = await s.signIn("08055550000", "customer", "Eve");
    expect((await checkout(b.id, eve.token)).status).toBe(404);

    await paid(b.id);
    expect((await checkout(b.id)).status).toBe(409); // already paid
    expect((await act(b.id, "confirm", emeka.token)).status).toBe(403);
    expect((await act(b.id, "done", emeka.token)).status).toBe(409); // not started
    await act(b.id, "start", emeka.token);
    expect((await act(b.id, "cancel", ada.token, { reason: "Too late now" })).status).toBe(409); // started: dispute instead
    await act(b.id, "done", emeka.token);
    expect((await act(b.id, "done", emeka.token)).status).toBe(409);
    await act(b.id, "confirm", ada.token);
    expect((await act(b.id, "confirm", ada.token)).status).toBe(409);
  });

  it("answers 503 when payments aren't switched on", async () => {
    const b = await accepted();
    await s.close();
    s = await startServer();
    const token = (await s.signIn("08034127790", "customer")).token;
    expect((await checkout(b.id, token)).body.error.code).toBe("payments_unavailable");
    expect((await s.call("POST", "/v1/webhooks/paystack", { body: charge("x").body, headers: { "x-paystack-signature": charge("x").signature } })).status).toBe(401);
  });

  it("keeps live keys off staging and test keys out of production", () => {
    const base = { NODE_ENV: "production", DATABASE_URL: "postgres://x@localhost/x", REDIS_URL: "redis://localhost", JWT_SECRET: "x".repeat(64), HASH_PEPPER: "y".repeat(64), SMS_PROVIDER: "console" };
    expect(() => loadConfig({ ...base, APP_ENV: "staging", PAYSTACK_SECRET_KEY: "sk_live_" + "a".repeat(32) })).toThrow(/live Paystack key/);
    expect(() => loadConfig({ ...base, APP_ENV: "staging", PAYSTACK_SECRET_KEY: PAYSTACK_KEY })).not.toThrow();
    expect(() => loadConfig({ ...base, SMS_PROVIDER: "termii", TERMII_API_KEY: "k", TERMII_SENDER_ID: "Alihome", PAYSTACK_SECRET_KEY: PAYSTACK_KEY })).toThrow(/test Paystack key/);
    expect(() => loadConfig({ ...base, APP_ENV: "staging", PAYSTACK_SECRET_KEY: "pk_test_abc" })).toThrow(/sk_test_/);
  });
});

describe("bank accounts and withdrawals", () => {
  async function earn() {
    const b = await accepted();
    await paid(b.id);
    await act(b.id, "start", emeka.token);
    await act(b.id, "confirm", ada.token);
  }

  it("adds accounts with the holder's name from the bank, and keeps withdrawals within the balance", async () => {
    expect((await s.call("POST", "/v1/provider/banks", { token: emeka.token, body: { bankCode: "058", accountNumber: "9999999999" } })).status).toBe(400);
    expect((await s.call("POST", "/v1/provider/banks", { token: emeka.token, body: { bankCode: "999", accountNumber: "0123456789" } })).status).toBe(400); // inactive bank
    const add = await s.call("POST", "/v1/provider/banks", { token: emeka.token, body: { bankCode: "058", accountNumber: "0123456789", holder: "Someone Else" } });
    expect(add.status).toBe(201);
    expect(add.body.accounts).toEqual([{ id: expect.any(String), name: "Guaranty Trust Bank •••• 6789", bank: "Guaranty Trust Bank", holder: "EMEKA NWOSU" }]);
    const bankId = add.body.accounts[0].id;
    expect((await s.call("POST", "/v1/provider/banks", { token: ada.token, body: { bankCode: "058", accountNumber: "0123456789" } })).status).toBe(403);

    await earn(); // ₦40,500 available
    const withdraw = (amount: number, id = bankId, token = emeka.token) => s.call("POST", "/v1/provider/withdrawals", { token, body: { amount, bankId: id } });
    expect((await withdraw(4999)).status).toBe(400);
    expect((await withdraw(50000)).body.error.code).toBe("insufficient_funds");

    // Two requests at once can't both spend the same money.
    // Called straight on the service too, so the requests really overlap inside the database.
    const me = { id: emeka.user.id, role: "provider" as const, exp: 0 };
    const direct = await Promise.allSettled(Array.from({ length: 6 }, () => s.payments.withdraw(me, { amount: 30000, bankId })));
    expect(direct.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await sql("update wallet_entries set status = 'rejected' where kind = 'withdrawal'"); // back to ₦40,500
    const both = await Promise.all(Array.from({ length: 6 }, () => withdraw(30000)));
    expect(both.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409, 409]);
    const w = both.find((r) => r.status === 201)!.body.withdrawal;
    expect(w).toMatchObject({ kind: "withdrawal", amount: -30000, status: "pending", title: "To Guaranty Trust Bank •••• 6789" });
    expect(w.ref).toMatch(/^AH-WD-\d+$/);
    expect((await s.call("GET", "/v1/provider/wallet", { token: emeka.token })).body).toMatchObject({ available: 10500, pending: 30000, monthEarned: 40500 });

    // Not someone else's account, and not one with a withdrawal on the way.
    await createProvider("+2348099990000", "Other Provider");
    const other = await s.signIn("08099990000", "provider");
    expect((await withdraw(5000, bankId, other.token)).status).toBe(400);
    expect((await s.call("DELETE", `/v1/provider/banks/${bankId}`, { token: other.token })).status).toBe(404);
    expect((await s.call("DELETE", `/v1/provider/banks/${bankId}`, { token: emeka.token })).status).toBe(409);
  });
});
