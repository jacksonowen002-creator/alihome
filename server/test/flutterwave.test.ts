import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadConfig } from "../src/config.js";
import { fakeFlutterwave, FLW_HASH, FLW_KEY } from "./fake-flutterwave.js";
import { createProvider, resetDb, sql, startServer } from "./helpers.js";

type Server = Awaited<ReturnType<typeof startServer>>;
type Person = Awaited<ReturnType<Server["signIn"]>>;
let s: Server;
let ada: Person;
let emeka: Person;
let fw: Awaited<ReturnType<typeof fakeFlutterwave>>;

const ADMIN = "ops@alihome.ng";
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
const types = (b: { events: { type: string }[] }) => b.events.map((e) => e.type);

beforeAll(async () => {
  fw = await fakeFlutterwave();
});
afterAll(() => fw.close());

beforeEach(async () => {
  await resetDb();
  fw.opened.clear();
  fw.txs.clear();
  fw.refunds.length = 0;
  fw.state.refundAnswer = 200;
  s = await startServer({ PAYMENT_PROVIDER: "flutterwave", FLUTTERWAVE_SECRET_KEY: FLW_KEY, FLUTTERWAVE_WEBHOOK_HASH: FLW_HASH, FLUTTERWAVE_BASE_URL: fw.url, SITE_URL: "https://www.alihome.ng" });
  await createProvider();
  await sql("insert into users (role, email, email_verified_at, name) values ('admin', $1, now(), 'Ernest Eke')", [ADMIN]);
  ada = await s.signIn("08034127790", "customer", "Ada Okafor");
  emeka = await s.signIn("08125560193", "provider");
  await sql("insert into listings (slug, provider_id, title, category, live, status, reviewed_at) values ('deep-home-cleaning', $1, 'Deep home cleaning', 'Cleaning', true, 'live', now())", [emeka.user.id]);
});
afterEach(() => s.close());

/** A booking with an accepted ₦45,000 quotation, waiting for payment. */
async function accepted() {
  const a = await s.call("POST", "/v1/me/addresses", { token: ada.token, body: { label: "Home", line: "14 Admiralty Way, Lekki", short: "Lekki Phase 1", area: "Lekki" } });
  const b = (await s.call("POST", "/v1/bookings", { token: ada.token, body: { listingSlug: "deep-home-cleaning", description: "3-bedroom flat, kitchen needs degreasing.", addressId: a.body.addresses[0].id, date: inDays(3) } })).body.booking;
  await s.call("POST", `/v1/bookings/${b.id}/quotation`, { token: emeka.token, body: { amount: 45000, date: inDays(4), notes: "Two cleaners.", validHours: 48 } });
  const r = await s.call("POST", `/v1/bookings/${b.id}/quotation/respond`, { token: ada.token, body: { accept: true } });
  expect(r.body.booking.status).toBe("awaiting_payment");
  return r.body.booking as { id: string; ref: string };
}

const checkout = (bookingId: string, channel = "card") => s.call("POST", "/v1/payments/initialize", { token: ada.token, body: { bookingId, channel, email: "ada@example.com" } });
const hook = (w: { body: unknown; headers?: Record<string, string> }) => s.call("POST", "/v1/webhooks/flutterwave", { body: w.body, headers: w.headers });
const get = async (id: string) => (await s.call("GET", `/v1/bookings/${id}`, { token: ada.token })).body.booking;
const act = (id: string, what: string, token: string, body: unknown = {}) => s.call("POST", `/v1/bookings/${id}/${what}`, { token, body });
const row = async (reference: string) => (await sql("select refund_state, refund_attempts, gateway_tx from payments where reference = $1", [reference]))[0];

/** Pays a booking through the webhook. Returns our reference and Flutterwave's transaction. */
async function paid(id: string) {
  const { reference } = (await checkout(id)).body;
  const t = fw.pay(reference);
  expect((await hook(fw.charged(t))).status).toBe(200);
  expect((await get(id)).status).toBe("scheduled");
  return { reference: reference as string, t };
}

async function adminToken() {
  await s.call("POST", "/v1/auth/otp/request", { body: { email: ADMIN, role: "admin" } });
  const r = await s.call("POST", "/v1/auth/otp/verify", { body: { email: ADMIN, role: "admin", code: s.mail.last(ADMIN) } });
  expect(r.status).toBe(200);
  return r.body.accessToken as string;
}

describe("paying with Flutterwave", () => {
  it("opens the checkout in naira and books the job when the webhook arrives", async () => {
    const b = await accepted();
    const init = await checkout(b.id);
    expect(init.status).toBe(200);
    expect(init.body).toMatchObject({ authorizationUrl: expect.stringContaining(init.body.reference), amount: 45000 });
    // Flutterwave is charged the naira amount from the quotation, and sends the customer back to the checkout page.
    expect(fw.opened.get(init.body.reference)).toMatchObject({ amount: 45000, currency: "NGN", email: "ada@example.com", options: "card", redirect: "https://www.alihome.ng/checkout" });
    expect(fw.opened.get((await checkout(b.id, "transfer")).body.reference)?.options).toBe("banktransfer");
    expect((await get(b.id)).status).toBe("awaiting_payment");

    const t = fw.pay(init.body.reference);
    expect((await hook(fw.charged(t))).status).toBe(200);
    expect(await get(b.id)).toMatchObject({ status: "scheduled", payment: { ref: init.body.reference, amount: 45000, commission: 4500, status: "held", method: "card" } });
    expect((await row(init.body.reference)).gateway_tx).toBe(String(t.id));

    // The webhook may come twice, and the return page checks too: one payment, one event.
    await hook(fw.charged(t));
    expect((await s.call("GET", `/v1/payments/verify/${init.body.reference}?tx=${t.id}`, { token: ada.token })).body.booking.status).toBe("scheduled");
    expect(types(await get(b.id)).filter((x) => x === "paid")).toHaveLength(1);
    expect((await s.call("GET", "/v1/provider/wallet", { token: emeka.token })).body).toMatchObject({ available: 0, held: 40500 });
  });

  it("checks the payment when the customer comes back, with or without Flutterwave's id", async () => {
    const one = await accepted();
    const a = (await checkout(one.id)).body.reference;
    // Opened but not paid: Flutterwave has no transaction yet, and nothing changes.
    expect((await s.call("GET", `/v1/payments/verify/${a}`, { token: ada.token })).body.booking.status).toBe("awaiting_payment");
    const t = fw.pay(a, { payment_type: "bank_transfer" });
    const r = await s.call("GET", `/v1/payments/verify/${a}?tx=${t.id}`, { token: ada.token });
    expect(r.body.booking).toMatchObject({ status: "scheduled", payment: { method: "transfer", status: "held" } });

    // Someone else's paid transaction id in the link pays nothing.
    const two = await accepted();
    const b = (await checkout(two.id)).body.reference;
    expect((await s.call("GET", `/v1/payments/verify/${b}?tx=${t.id}`, { token: ada.token })).body.booking.status).toBe("awaiting_payment");
    expect((await s.call("GET", `/v1/payments/verify/${b}?tx=abc`, { token: ada.token })).status).toBe(400);
    fw.pay(b);
    expect((await s.call("GET", `/v1/payments/verify/${b}`, { token: ada.token })).body.booking.status).toBe("scheduled");

    const eve = await s.signIn("08055550000", "customer", "Eve");
    expect((await s.call("GET", `/v1/payments/verify/${b}`, { token: eve.token })).status).toBe(404);
  });
});

describe("the Flutterwave webhook", () => {
  it("accepts only the secret hash, in either of Flutterwave's two forms", async () => {
    const b = await accepted();
    const { reference } = (await checkout(b.id)).body;
    const t = fw.pay(reference);
    const w = fw.charged(t);

    expect((await hook({ body: w.body })).status).toBe(401);
    expect((await hook(fw.charged(t, "someone-elses-hash-000000000000"))).status).toBe(401);
    expect((await hook({ body: w.body, headers: { "flutterwave-signature": fw.signature(w.body, "someone-elses-hash-000000000000") } })).status).toBe(401);
    expect((await get(b.id)).status).toBe("awaiting_payment");
    // Paystack's address doesn't exist while Flutterwave is the provider.
    expect((await s.call("POST", "/v1/webhooks/paystack", { body: w.body, headers: w.headers })).status).toBe(404);

    expect((await hook({ body: w.body, headers: { "flutterwave-signature": fw.signature(w.body) } })).status).toBe(200);
    expect((await get(b.id)).status).toBe("scheduled");
  });

  it("reads the charge again from Flutterwave, and checks it against our own numbers", async () => {
    const b = await accepted();
    const ref = async () => (await checkout(b.id)).body.reference as string;

    // The call says "successful", Flutterwave's own record says failed.
    const failed = fw.pay(await ref(), { status: "failed" });
    expect((await hook(fw.charged({ ...failed, status: "successful" }))).status).toBe(200);
    // Paid, but not what we asked Flutterwave to charge.
    expect((await hook(fw.charged(fw.pay(await ref(), { amount: 100 })))).status).toBe(200);
    expect((await hook(fw.charged(fw.pay(await ref(), { currency: "USD" })))).status).toBe(200);
    // A transaction Flutterwave doesn't know: answered as a failure, so a real one would be sent again.
    expect((await hook(fw.charged({ id: 999, tx_ref: "AH-PY-0000000000000000", amount: 45000, status: "successful" }))).status).toBe(502);
    expect((await hook({ body: { event: "transfer.completed", data: { id: 1 } }, headers: { "verif-hash": FLW_HASH } })).status).toBe(200);
    expect((await get(b.id)).status).toBe("awaiting_payment");
  });
});

describe("refunds through Flutterwave", () => {
  it("refunds a cancelled booking in full, and follows the refund notice", async () => {
    const b = await accepted();
    const { reference, t } = await paid(b.id);
    const x = (await act(b.id, "cancel", ada.token, { reason: "Travelling that week" })).body.booking;
    expect(x).toMatchObject({ status: "cancelled", payment: { status: "refunded", refunded: 45000 } });
    // A full refund goes without an amount, so it works while partial refunds are off on the account.
    await vi.waitFor(async () => expect((await row(reference)).refund_state).toBe("sent"));
    await s.payments.flushRefunds();
    expect(fw.refunds).toEqual([{ id: t.id, comments: `Alihome ${reference}` }]);

    expect((await hook(fw.refunded(t.id, "pending-bank-transfer"))).status).toBe(200);
    expect((await row(reference)).refund_state).toBe("sent");
    expect((await hook(fw.refunded(t.id, "completed-bank-transfer"))).status).toBe(200);
    expect((await row(reference)).refund_state).toBe("processed");

    await hook(fw.refunded(t.id, "failed"));
    expect((await row(reference)).refund_state).toBe("failed");
    const token = await adminToken();
    expect((await s.call("GET", "/v1/admin/refunds", { token })).body.refunds).toMatchObject([{ amount: 45000, state: "failed", reference }]);
  });

  it("sends the naira amount for a partial refund", async () => {
    const b = await accepted();
    const { t } = await paid(b.id);
    await act(b.id, "start", emeka.token);
    await act(b.id, "done", emeka.token);
    const c = (await s.call("POST", "/v1/complaints", { token: ada.token, body: { bookingId: b.id, reason: "Poor quality", details: "The kitchen was not degreased at all.", photos: [PNG], want: "partial" } })).body.complaint;
    const token = await adminToken();
    expect((await s.call("POST", `/v1/admin/complaints/${c.id}/decision`, { token, body: { type: "partial", refund: 15000, note: "Kitchen redone by someone else.", override: true } })).status).toBe(200);
    await vi.waitFor(async () => {
      await s.payments.flushRefunds();
      expect(fw.refunds).toMatchObject([{ id: t.id, amount: 15000 }]);
    });
  });

  it("puts a refund Flutterwave refused back in the queue, and sends it once", async () => {
    const b = await accepted();
    const { reference, t } = await paid(b.id);
    fw.state.refundAnswer = 400;
    await act(b.id, "cancel", ada.token, { reason: "Travelling that week" });
    await vi.waitFor(async () => {
      await s.payments.flushRefunds();
      const p = await row(reference);
      expect(p.refund_state).toBe("pending");
      expect(p.refund_attempts).toBeGreaterThan(0);
    });
    fw.state.refundAnswer = 200;
    await Promise.all(Array.from({ length: 5 }, () => s.payments.flushRefunds()));
    expect(fw.refunds).toMatchObject([{ id: t.id }]);
    expect((await row(reference)).refund_state).toBe("sent");
  });

  it("never sends a refund again while nobody knows whether the first one went through", async () => {
    const b = await accepted();
    const { reference, t } = await paid(b.id);
    // Flutterwave times out: the refund may or may not have been taken.
    fw.state.refundAnswer = 504;
    await act(b.id, "cancel", ada.token, { reason: "Travelling that week" });
    await vi.waitFor(async () => expect(await row(reference)).toMatchObject({ refund_state: "pending", refund_attempts: 8 }));
    fw.state.refundAnswer = 200;
    await s.payments.flushRefunds();
    expect(fw.refunds).toEqual([]);

    // It waits on the admin desk. Once the admin has checked Flutterwave's dashboard, they send it again.
    const token = await adminToken();
    const list = (await s.call("GET", "/v1/admin/refunds", { token })).body.refunds;
    expect(list).toMatchObject([{ reference, state: "gave_up" }]);
    expect((await s.call("POST", `/v1/admin/refunds/${list[0].id}`, { token, body: { action: "retry" } })).status).toBe(200);
    await vi.waitFor(async () => expect((await row(reference)).refund_state).toBe("sent"));
    expect(fw.refunds).toMatchObject([{ id: t.id }]);

    // The same for a server that died in the middle of the call.
    await sql("update payments set refund_state = 'sending', refund_attempts = 1, refund_try_at = now() - interval '10 minutes' where reference = $1", [reference]);
    await s.payments.flushRefunds();
    expect(fw.refunds).toHaveLength(1);
    expect(await row(reference)).toMatchObject({ refund_state: "pending", refund_attempts: 8 });

    // Flutterwave's notice then says it did go through: settled, and off the admin's list.
    await hook(fw.refunded(t.id));
    expect((await row(reference)).refund_state).toBe("processed");
    expect((await s.call("GET", "/v1/admin/refunds", { token })).body.refunds).toEqual([]);
  });
});

describe("banks through Flutterwave", () => {
  it("lists the banks and takes the holder's name from the bank", async () => {
    expect((await s.call("GET", "/v1/payments/banks", { token: emeka.token })).body.banks).toEqual([{ code: "044", name: "Access Bank" }, { code: "058", name: "GTBank Plc" }]);
    expect((await s.call("POST", "/v1/provider/banks", { token: emeka.token, body: { bankCode: "044", accountNumber: "9999999999" } })).status).toBe(400);
    const add = await s.call("POST", "/v1/provider/banks", { token: emeka.token, body: { bankCode: "044", accountNumber: "0690000032" } });
    expect(add.status).toBe(201);
    expect(add.body.accounts).toEqual([{ id: expect.any(String), name: "Access Bank •••• 0032", bank: "Access Bank", holder: "EMEKA NWOSU" }]);
  });
});

describe("Flutterwave settings", () => {
  it("keeps live keys off staging, test keys out of production, and needs the webhook hash", () => {
    const base = { NODE_ENV: "production", DATABASE_URL: "postgres://x@localhost/x", REDIS_URL: "redis://localhost", JWT_SECRET: "x".repeat(64), HASH_PEPPER: "y".repeat(64), SMS_PROVIDER: "console", PAYMENT_PROVIDER: "flutterwave", FLUTTERWAVE_WEBHOOK_HASH: FLW_HASH };
    const live = "FLWSECK-" + "a".repeat(32) + "-X";
    const real = { ...base, SMS_PROVIDER: "termii", TERMII_API_KEY: "k", TERMII_SENDER_ID: "Alihome", MAIL_PROVIDER: "smtp", SMTP_HOST: "h", SMTP_USER: "u", SMTP_PASS: "p", MAIL_FROM: "Alihome <no-reply@alihome.ng>" };
    expect(() => loadConfig({ ...base, APP_ENV: "staging", FLUTTERWAVE_SECRET_KEY: live })).toThrow(/live Flutterwave key/);
    expect(() => loadConfig({ ...base, APP_ENV: "staging", FLUTTERWAVE_SECRET_KEY: FLW_KEY })).not.toThrow();
    expect(() => loadConfig({ ...real, FLUTTERWAVE_SECRET_KEY: FLW_KEY })).toThrow(/test Flutterwave key/);
    expect(() => loadConfig({ ...real, FLUTTERWAVE_SECRET_KEY: live })).not.toThrow();
    // The shape Flutterwave gives live keys: two parts with a hyphen between them.
    const live2 = "FLWSECK-" + "0123456789abcdef".repeat(2) + "-" + "1a2b3c4d5e6fvt" + "-X";
    expect(() => loadConfig({ ...real, FLUTTERWAVE_SECRET_KEY: live2 })).not.toThrow();
    expect(() => loadConfig({ ...base, APP_ENV: "staging", FLUTTERWAVE_SECRET_KEY: live2 })).toThrow(/live Flutterwave key/);
    expect(() => loadConfig({ ...real, FLUTTERWAVE_SECRET_KEY: live2 + " " })).toThrow(/FLWSECK/);
    // Launching with email codes only: no SMS account is needed, and demo numbers are still refused.
    expect(() => loadConfig({ ...real, SMS_PROVIDER: "off", TERMII_API_KEY: undefined, TERMII_SENDER_ID: undefined, FLUTTERWAVE_SECRET_KEY: live2 })).not.toThrow();
    expect(() => loadConfig({ ...real, SMS_PROVIDER: "console", FLUTTERWAVE_SECRET_KEY: live2 })).toThrow(/SMS_PROVIDER=console is not allowed/);
    expect(() => loadConfig({ ...real, SMS_PROVIDER: "off", FLUTTERWAVE_SECRET_KEY: live2, DEMO_PHONES: "08034127790", DEMO_CODE: "482913" })).toThrow(/only with APP_ENV=staging/);
    expect(() => loadConfig({ ...base, APP_ENV: "staging", FLUTTERWAVE_SECRET_KEY: FLW_KEY, FLUTTERWAVE_WEBHOOK_HASH: "" })).toThrow(/FLUTTERWAVE_WEBHOOK_HASH is required/);
    expect(() => loadConfig({ ...base, APP_ENV: "staging", FLUTTERWAVE_SECRET_KEY: "FLWPUBK_TEST-abc-X" })).toThrow(/FLWSECK/);
  });
});
