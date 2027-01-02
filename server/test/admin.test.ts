import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { fakePaystack, PAYSTACK_KEY } from "./fake-paystack.js";
import { createProvider, resetDb, sql, startServer } from "./helpers.js";

type Server = Awaited<ReturnType<typeof startServer>>;
type Person = Awaited<ReturnType<Server["signIn"]>>;
let s: Server;
let ada: Person;
let emeka: Person;
let boss: { token: string; cookie: string };
let ps: Awaited<ReturnType<typeof fakePaystack>>;

const ADMIN = "ops@alihome.ng";
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

beforeAll(async () => {
  ps = await fakePaystack();
});
afterAll(() => ps.close());

/** Signs the admin in through the real emailed-code flow. */
async function adminSignIn(email = ADMIN) {
  const r1 = await s.call("POST", "/v1/auth/otp/request", { body: { email, role: "admin" } });
  expect(r1.status).toBe(202);
  const code = s.mail.last(email);
  const r2 = await s.call("POST", "/v1/auth/otp/verify", { body: { email, role: "admin", code } });
  expect(r2.status).toBe(200);
  return { token: r2.body.accessToken as string, cookie: r2.headers.get("set-cookie")!.split(";")[0]! };
}

beforeEach(async () => {
  await resetDb();
  ps.txs.clear();
  ps.refunds.length = 0;
  s = await startServer({ PAYSTACK_SECRET_KEY: PAYSTACK_KEY, PAYSTACK_BASE_URL: ps.url });
  await createProvider();
  await sql("insert into users (role, email, email_verified_at, name) values ('admin', $1, now(), 'Ernest Eke')", [ADMIN]);
  ada = await s.signIn("08034127790", "customer", "Ada Okafor");
  emeka = await s.signIn("08125560193", "provider");
  await sql("insert into listings (slug, provider_id, title, category, live, status, reviewed_at, areas) values ('deep-home-cleaning', $1, 'Deep home cleaning', 'Cleaning', true, 'live', now(), '{Lekki}')", [emeka.user.id]);
  boss = await adminSignIn();
});
afterEach(() => s.close());

const as = (method: string, path: string, body?: unknown) => s.call(method, path, { token: boss.token, ...(body !== undefined ? { body } : {}) });
const act = (id: string, what: string, token: string, body: unknown = {}) => s.call("POST", `/v1/bookings/${id}/${what}`, { token, body });

/** A ₦45,000 booking taken as far as `stage`. */
async function booking(stage: "quoted" | "paid" | "done" | "completed") {
  const a = await s.call("POST", "/v1/me/addresses", { token: ada.token, body: { label: "Home", line: "14 Admiralty Way, Lekki", short: "Lekki Phase 1", area: "Lekki" } });
  const b = (await s.call("POST", "/v1/bookings", { token: ada.token, body: { listingSlug: "deep-home-cleaning", description: "3-bedroom flat, kitchen needs degreasing.", addressId: a.body.addresses[0].id, date: inDays(3) } })).body.booking;
  await act(b.id, "quotation", emeka.token, { amount: 45000, date: inDays(4), notes: "Two cleaners.", validHours: 48 });
  if (stage === "quoted") return b as { id: string; ref: string };
  await act(b.id, "quotation/respond", ada.token, { accept: true });
  const { reference } = (await s.call("POST", "/v1/payments/initialize", { token: ada.token, body: { bookingId: b.id, email: "ada@example.com" } })).body;
  const w = ps.signed("charge.success", { reference, status: "success", amount: 4_500_000, currency: "NGN", channel: "card" });
  await s.call("POST", "/v1/webhooks/paystack", { body: w.body, headers: { "x-paystack-signature": w.signature } });
  if (stage === "paid") return b as { id: string; ref: string };
  await act(b.id, "start", emeka.token);
  await act(b.id, "done", emeka.token);
  if (stage === "completed") await act(b.id, "confirm", ada.token);
  return b as { id: string; ref: string };
}

const application = (extra: Record<string, unknown> = {}) => ({
  name: "Tunde Bakare",
  business: "Sparkle Homes",
  phone: "08051112222",
  email: "tunde@example.com",
  category: "Cleaning",
  state: "Lagos",
  city: "Lagos Island",
  areas: ["Ikoyi", "Victoria Island"],
  experience: "3–5 years",
  documents: { nin: PNG, address: PNG },
  ...extra,
});

describe("admin sign-in", () => {
  it("signs admins in by email only, keeps unknown emails indistinguishable, and guards every admin route", async () => {
    expect((await s.call("POST", "/v1/auth/otp/request", { body: { phone: "08034127790", role: "admin" } })).status).toBe(400);
    const sentBefore = s.mail.sent.length;
    expect((await s.call("POST", "/v1/auth/otp/request", { body: { email: "nobody@alihome.ng", role: "admin" } })).status).toBe(202);
    expect(s.mail.sent.length).toBe(sentBefore);
    expect((await s.call("GET", "/v1/admin/overview")).status).toBe(401);
    expect((await s.call("GET", "/v1/admin/overview", { token: ada.token })).status).toBe(403);
    expect((await s.call("GET", "/v1/admin/customers", { token: emeka.token })).status).toBe(403);
    const o = await as("GET", "/v1/admin/overview");
    expect(o.status).toBe(200);
    expect(o.body.months).toHaveLength(12);
    expect(o.body).toMatchObject({ customers: 1, activeProviders: 1, counts: { applications: 0, withdrawals: 0, complaints: 0 } });
    // The admin cookie refreshes only the admin session, and the session can't be stretched past 12 hours.
    const r = await s.call("POST", "/v1/auth/refresh?role=admin", { headers: { cookie: boss.cookie.replace(/^[^=]+/, "ah_rt_a"), "x-requested-with": "alihome" } });
    expect(r.status).toBe(200);
    const [{ hours }] = await sql("select extract(epoch from max(expires_at) - now()) / 3600 as hours from refresh_tokens t join users u on u.id = t.user_id where u.role = 'admin'");
    expect(Number(hours)).toBeLessThanOrEqual(12);
  });
});

describe("provider applications", () => {
  it("approves an application into a provider who can sign in, and is listed once their service is approved", async () => {
    const a = await s.call("POST", "/v1/provider-applications", { body: application() });
    expect(a.status).toBe(201);
    expect((await s.call("POST", "/v1/provider-applications", { body: application() })).status).toBe(409);
    expect((await s.call("POST", "/v1/provider-applications", { body: application({ phone: "08051113333", documents: { nin: "data:text/html;base64,PGI+", address: PNG } }) })).status).toBe(400);
    expect((await s.call("POST", "/v1/provider-applications", { body: application({ phone: "08125560193" }) })).status).toBe(409);

    const list = (await as("GET", "/v1/admin/providers")).body;
    expect(list.applications).toHaveLength(1);
    expect(list.applications[0]).toMatchObject({ name: "Tunde Bakare", status: "submitted", documents: ["nin", "address"] });
    expect(list.applications[0].nin).toBeUndefined();
    // Each document is its own file; a big photo is made small enough for a slow connection.
    const docs = `/v1/admin/applications/${a.body.application.id}/documents`;
    const open = (path: string, token?: string) => s.app.inject({ method: "GET", url: path, headers: token ? { authorization: `Bearer ${token}` } : {} });
    const nin = await open(`${docs}/nin`, boss.token);
    expect(nin.statusCode).toBe(200);
    expect(nin.headers["content-type"]).toMatch(/^image\//);
    expect(nin.headers["cache-control"]).toBe("no-store");
    expect((await open(`${docs}/nin`)).statusCode).toBe(401);
    expect((await open(`${docs}/nin`, emeka.token)).statusCode).toBe(403);
    expect((await open(`${docs}/other`, boss.token)).statusCode).toBe(400);
    const big = await sharp(randomBytes(2400 * 1000 * 3), { raw: { width: 2400, height: 1000, channels: 3 } }).jpeg({ quality: 60 }).toBuffer();
    await sql(`update provider_applications set documents = jsonb_build_object('nin', 'data:image/jpeg;base64,${big.toString("base64")}', 'address', 'data:application/pdf;base64,JVBERi0xLjQ=')`);
    const small = await open(`${docs}/nin`, boss.token);
    expect(small.headers["content-type"]).toBe("image/webp");
    expect((await sharp(small.rawPayload).metadata()).width).toBe(2000);
    const pdf = await open(`${docs}/address`, boss.token);
    expect(pdf.headers["content-type"]).toBe("application/pdf");
    expect(pdf.rawPayload.toString()).toBe("%PDF-1.4");

    expect((await as("POST", `/v1/admin/applications/${a.body.application.id}/decision`, { approve: true })).status).toBe(200);
    expect((await as("POST", `/v1/admin/applications/${a.body.application.id}/decision`, { approve: true })).status).toBe(409);
    const listed = async () => (await s.call("GET", "/v1/catalog/listings")).body.listings.map((l: { title: string; provider: { name: string } }) => `${l.title}/${l.provider.name}`);
    // Approved, but not shown to customers until the provider has finished their service and it is reviewed.
    expect(await listed()).not.toContain("Cleaning services/Tunde Bakare");

    // The new provider signs in with the application's email.
    expect((await s.call("POST", "/v1/auth/otp/request", { body: { email: "tunde@example.com", role: "provider" } })).status).toBe(202);
    const code = s.mail.last("tunde@example.com");
    const v = await s.call("POST", "/v1/auth/otp/verify", { body: { email: "tunde@example.com", role: "provider", code } });
    expect(v.status).toBe(200);
    expect(v.body.user).toMatchObject({ role: "provider", name: "Tunde Bakare" });
    const n = (await s.call("GET", "/v1/notifications", { token: v.body.accessToken })).body.items;
    expect(n[0].title).toBe("You're verified");
    expect(n[0].href).toBe("/provider/services");

    const me = { token: v.body.accessToken as string };
    const [draft] = (await s.call("GET", "/v1/provider/listings", me)).body.listings;
    expect(draft).toMatchObject({ title: "Cleaning services", status: "draft", photos: [] });
    const body = { slug: draft.slug, title: draft.title, category: draft.category, about: draft.about, includes: [], areas: draft.areas, submit: true };
    expect((await s.call("POST", "/v1/provider/listings", { ...me, body: { ...body, photos: [] } })).status).toBe(400);
    const photo = (await s.upload(me.token, Buffer.from(PNG.split(",")[1]!, "base64"))).body.url;
    expect((await s.call("POST", "/v1/provider/listings", { ...me, body: { ...body, photos: [photo] } })).body.status).toBe("review");
    expect(await listed()).not.toContain("Cleaning services/Tunde Bakare");
    const waiting = (await as("GET", "/v1/admin/listings")).body.listings.find((l: { slug: string }) => l.slug === draft.slug);
    expect((await as("POST", `/v1/admin/listings/${waiting.id}/decision`, { approve: true })).status).toBe(200);
    expect(await listed()).toContain("Cleaning services/Tunde Bakare");
    expect((await as("GET", "/v1/admin/log")).body.log.map((l: { text: string }) => l.text)).toContain("Ernest Eke approved Tunde Bakare (Sparkle Homes) as a provider");
  });

  it("rejects with a reason, and the applicant can apply again", async () => {
    const a = (await s.call("POST", "/v1/provider-applications", { body: application() })).body.application;
    // The applicant's page can ask how it stands, with the id it was given and nothing else.
    const status = () => s.call("GET", `/v1/provider-applications/${a.id}`);
    expect((await status()).body.application).toEqual({ status: "submitted", note: null, reviewedAt: null });
    expect((await s.call("GET", "/v1/provider-applications/7b0d9a52-6d0a-4c57-9d6b-0f6f3f0d2a11")).status).toBe(404);
    expect((await s.call("GET", "/v1/provider-applications/not-an-id")).status).toBe(400);
    expect((await as("POST", `/v1/admin/applications/${a.id}/decision`, { approve: false })).status).toBe(400);
    expect((await as("POST", `/v1/admin/applications/${a.id}/decision`, { approve: false, note: "The ID photo is blurry." })).status).toBe(200);
    const after = (await status()).body.application;
    expect(after).toMatchObject({ status: "rejected", note: "The ID photo is blurry." });
    expect(Object.keys(after).sort()).toEqual(["note", "reviewedAt", "status"]);
    expect((await s.call("POST", "/v1/provider-applications", { body: application() })).status).toBe(201);
  });
});

describe("accounts", () => {
  it("blocks a customer from new requests and suspends a provider out of search and sessions", async () => {
    expect((await as("POST", `/v1/admin/users/${ada.user.id}/status`, { status: "blocked" })).status).toBe(200);
    const a = await s.call("POST", "/v1/me/addresses", { token: ada.token, body: { label: "Home", line: "14 Admiralty Way", short: "Lekki", area: "Lekki" } });
    const r = await s.call("POST", "/v1/bookings", { token: ada.token, body: { listingSlug: "deep-home-cleaning", description: "3-bedroom flat, kitchen needs degreasing.", addressId: a.body.addresses[0].id, date: inDays(3) } });
    expect(r.body.error.code).toBe("blocked");
    expect((await as("GET", "/v1/admin/customers")).body.customers[0]).toMatchObject({ name: "Ada Okafor", status: "blocked" });

    expect((await as("POST", `/v1/admin/users/${emeka.user.id}/status`, { status: "suspended", note: "Asked a customer for cash." })).status).toBe(200);
    expect((await s.call("GET", "/v1/catalog/listings")).body.listings).toHaveLength(0);
    expect((await s.call("POST", "/v1/auth/refresh?role=provider", { headers: { cookie: emeka.cookie.replace(/^[^=]+/, "ah_rt_p"), "x-requested-with": "alihome" } })).status).toBe(401);
    expect((await as("POST", `/v1/admin/users/${emeka.user.id}/status`, { status: "active" })).status).toBe(200);
    expect((await s.call("GET", "/v1/catalog/listings")).body.listings).toHaveLength(1);
    // Admin accounts can't be changed from the desk.
    const [boss_] = await sql("select id from users where role = 'admin'");
    expect((await as("POST", `/v1/admin/users/${boss_.id}/status`, { status: "suspended" })).status).toBe(404);
  });
});

describe("bookings and money", () => {
  it("cancels a paid booking with a full refund, and releases a job marked done", async () => {
    const paid = await booking("paid");
    const c = await as("POST", `/v1/admin/bookings/${paid.id}/cancel`, { reason: "Provider unavailable" });
    expect(c.status).toBe(200);
    expect(c.body.booking).toMatchObject({ status: "cancelled", payment: { status: "refunded", refunded: 45000 } });
    expect((await as("POST", `/v1/admin/bookings/${paid.id}/cancel`, { reason: "Again" })).status).toBe(409);

    const done = await booking("done");
    const r = await as("POST", `/v1/admin/bookings/${done.id}/release`);
    expect(r.status).toBe(200);
    expect(r.body.booking).toMatchObject({ status: "completed", payment: { status: "released" } });
    const all = (await as("GET", "/v1/admin/bookings")).body.items;
    expect(all).toHaveLength(2);
    const msgs = (await as("GET", `/v1/admin/bookings/${done.id}/messages`)).body.messages;
    expect(msgs.length).toBeGreaterThan(0);
  });

  it("marks a withdrawal paid or rejects it back into the wallet", async () => {
    await booking("completed");
    await sql("insert into bank_accounts (provider_id, bank_code, bank_name, account_number, holder) values ($1, '058', 'GTBank', '0123456789', 'EMEKA NWOSU')", [emeka.user.id]);
    const [bank] = await sql("select id from bank_accounts");
    const w1 = await s.call("POST", "/v1/provider/withdrawals", { token: emeka.token, body: { amount: 10000, bankId: bank.id } });
    expect(w1.status).toBe(201);
    const w2 = (await s.call("POST", "/v1/provider/withdrawals", { token: emeka.token, body: { amount: 5000, bankId: bank.id } })).body.withdrawal;
    const list = (await as("GET", "/v1/admin/withdrawals")).body.withdrawals;
    expect(list).toHaveLength(2);
    expect(list.find((w: { id: string }) => w.id === w1.body.withdrawal.id)).toMatchObject({ amount: 10000, status: "pending", providerName: "Emeka Nwosu" });
    expect((await as("POST", `/v1/admin/withdrawals/${w1.body.withdrawal.id}`, { status: "paid" })).status).toBe(200);
    expect((await as("POST", `/v1/admin/withdrawals/${w1.body.withdrawal.id}`, { status: "rejected" })).status).toBe(409);
    expect((await as("POST", `/v1/admin/withdrawals/${w2.id}`, { status: "rejected", note: "Wrong account." })).status).toBe(200);
    const wallet = (await s.call("GET", "/v1/provider/wallet", { token: emeka.token })).body;
    // 45,000 − 10% = 40,500 earned; 10,000 paid out; the rejected 5,000 is back.
    expect(wallet.available).toBe(30500);
  });
});

describe("complaints, disputes and reviews", () => {
  it("decides a dispute, keeps notes, and won't resolve a dispute without a decision", async () => {
    const b = await booking("done");
    const d = (await s.call("POST", "/v1/complaints", { token: ada.token, body: { bookingId: b.id, reason: "Poor quality", details: "The kitchen was not degreased at all.", want: "partial" } })).body.complaint;
    expect((await as("POST", `/v1/admin/complaints/${d.id}`, { status: "resolved" })).status).toBe(409);
    const n = await as("POST", `/v1/admin/complaints/${d.id}`, { status: "investigating", note: "Called both sides." });
    expect(n.body.complaint).toMatchObject({ status: "investigating", notes: [{ who: "Ernest Eke", text: "Called both sides." }] });
    const dec = await as("POST", `/v1/admin/complaints/${d.id}/decision`, { type: "partial", refund: 15000, note: "Half the kitchen was done.", override: true });
    expect(dec.status).toBe(200);
    expect(dec.body.complaint).toMatchObject({ status: "resolved", refund: 15000 });
    expect((await as("GET", "/v1/admin/complaints")).body.complaints[0].notes).toHaveLength(1);
  });

  it("hides a review from the listing's rating", async () => {
    const b = await booking("completed");
    await s.call("POST", `/v1/bookings/${b.id}/review`, { token: ada.token, body: { stars: 1, text: "Call me on 08031234567 instead" } });
    expect((await s.call("GET", "/v1/catalog/listings")).body.listings[0].reviews).toBe(1);
    expect((await as("POST", `/v1/admin/reviews/${b.id}`, { hidden: true })).status).toBe(200);
    expect((await s.call("GET", "/v1/catalog/listings")).body.listings[0].reviews).toBe(0);
    expect((await s.call("GET", "/v1/catalog/listings/deep-home-cleaning/reviews")).body.reviews).toHaveLength(0);
  });
});

describe("site settings", () => {
  it("saves states, categories and banners for the site, with safe links and images only", async () => {
    expect((await s.call("GET", "/v1/catalog/settings")).body.settings).toBeNull();
    const value = {
      states: [{ name: "Lagos", live: true, areas: ["Lekki", "Ikoyi"] }],
      categories: [{ name: "Cleaning", icon: "sparkle", live: true }],
      banners: [{ id: "b1", tag: "New", title: "Clean homes", body: "Book a cleaner", cta: "Request a quote", href: "/#how-it-works", image: PNG, status: "active" }],
    };
    expect((await s.call("PUT", "/v1/admin/settings", { token: ada.token, body: value })).status).toBe(403);
    expect((await as("PUT", "/v1/admin/settings", { ...value, banners: [{ ...value.banners[0], href: "javascript:alert(1)" }] })).status).toBe(400);
    expect((await as("PUT", "/v1/admin/settings", { ...value, banners: [{ ...value.banners[0], href: "//evil.example" }] })).status).toBe(400);
    expect((await as("PUT", "/v1/admin/settings", { ...value, banners: [{ ...value.banners[0], image: "data:image/svg+xml;base64,PHN2Zz4=" }] })).status).toBe(400);
    expect((await as("PUT", "/v1/admin/settings", value)).status).toBe(200);
    expect((await s.call("GET", "/v1/catalog/settings")).body.settings).toEqual(value);

    // A second change shows at once, for visitors and for the desk; no browser may keep the copy from before it.
    const more = { ...value, states: [...value.states, { name: "Kano", live: false, areas: [] }], categories: [...value.categories, { name: "Barbing", icon: "grid", live: true }] };
    expect((await as("PUT", "/v1/admin/settings", more)).status).toBe(200);
    const pub = await s.call("GET", "/v1/catalog/settings");
    expect(pub.body.settings).toEqual(more);
    expect(pub.headers.get("cache-control")).toBe("no-cache");
    const desk = await as("GET", "/v1/admin/settings");
    expect(desk.body.settings).toEqual(more);
    expect(desk.headers.get("cache-control")).toBe("no-store");
    expect((await s.call("GET", "/v1/admin/settings", { token: ada.token })).status).toBe(403);
  });
});

describe("dispute management", () => {
  const dispute = async (want = "partial") => {
    const b = await booking("done");
    const r = await s.call("POST", "/v1/complaints", { token: ada.token, body: { bookingId: b.id, reason: "Poor quality", details: "The kitchen was not degreased at all.", photos: [PNG], want } });
    expect(r.status).toBe(201);
    return { b, c: r.body.complaint as { id: string; ref: string; dispute: { respondBy?: string } } };
  };
  const mine = async (token: string) => (await s.call("GET", "/v1/complaints", { token })).body.complaints[0];
  const say = (id: string, token: string, text: string, photos: string[] = []) => s.call("POST", `/v1/complaints/${id}/messages`, { token, body: { text, photos } });

  it("gives the provider 48 hours to answer before the admin decides, unless both agree", async () => {
    const { c } = await dispute();
    const hours = (new Date(c.dispute.respondBy!).getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(47.9);
    expect(hours).toBeLessThanOrEqual(48);
    expect((await mine(ada.token)).photos).toEqual([PNG]);

    const early = await as("POST", `/v1/admin/complaints/${c.id}/decision`, { type: "release", note: "Looks fine." });
    expect(early.status).toBe(409);
    expect(early.body.error.message).toMatch(/provider has until/);
    const ok = await as("POST", `/v1/admin/complaints/${c.id}/decision`, { type: "release", note: "Both called us and agreed.", override: true });
    expect(ok.status).toBe(200);
    expect((await as("GET", "/v1/admin/log")).body.log[0].text).toMatch(/before the provider responded \(both agreed\)/);

    // Once the provider has answered (or the time is up), no confirmation is needed.
    const two = await dispute("full");
    await say(two.c.id, emeka.token, "We cleaned everything, the customer was home.");
    expect((await mine(ada.token)).dispute.response.text).toMatch(/cleaned everything/);
    expect((await as("POST", `/v1/admin/complaints/${two.c.id}/decision`, { type: "release", note: "Photos show the work." })).status).toBe(200);
    const three = await dispute("full");
    await sql("update complaints set respond_by = now() - interval '1 minute' where id = $1", [three.c.id]);
    expect((await as("POST", `/v1/admin/complaints/${three.c.id}/decision`, { type: "full", note: "No answer from the provider." })).status).toBe(200);
  });

  it("keeps one conversation with photo evidence that both sides and the admin see", async () => {
    const { b, c } = await dispute();
    expect((await say(c.id, ada.token, "Here is the kitchen this morning.", [PNG])).status).toBe(200);
    expect((await notesFor(emeka.token))[0]).toMatchObject({ title: `Ada Okafor on dispute ${c.ref}` });
    expect((await say(c.id, emeka.token, "We can come back on Saturday to redo it.")).status).toBe(200);
    expect((await notesFor(ada.token))[0]?.title).toMatch(/on dispute/);
    const a = await as("POST", `/v1/admin/complaints/${c.id}/messages`, { text: "Can both of you do Saturday 10am?" });
    expect(a.status).toBe(200);
    expect(a.body.complaint?.status).toBe("investigating");

    for (const token of [ada.token, emeka.token]) {
      const t = (await mine(token)).dispute.thread;
      expect(t.map((m: { from: string }) => m.from)).toEqual(["customer", "provider", "admin"]);
      expect(t[0].photos).toEqual([PNG]);
      expect(t[2].name).toBe("Ernest Eke · Alihome");
    }
    // Only image evidence, only from the people on the dispute, only while it's open.
    expect((await say(c.id, ada.token, "Look", ["data:image/svg+xml;base64,PHN2Zz4="])).status).toBe(400);
    expect((await say(c.id, ada.token, "Look", ["https://evil.example/x.png"])).status).toBe(400);
    const other = await s.signIn("08099990000", "customer", "Bola Ade");
    expect((await say(c.id, other.token, "I'm not on this job")).status).toBe(404);
    // A disputed job can't be cancelled around the dispute (its money would stay held forever).
    expect((await as("POST", `/v1/admin/bookings/${b.id}/cancel`, { reason: "Shortcut" })).status).toBe(409);
    await as("POST", `/v1/admin/complaints/${c.id}/decision`, { type: "fix", note: "Provider returns Saturday 10am." });
    expect((await say(c.id, ada.token, "Thanks")).status).toBe(409);
  });

  it("reminds the provider once when the deadline is near", async () => {
    const { c } = await dispute();
    expect(await s.feedback.remindDisputes()).toBe(0);
    await sql("update complaints set respond_by = now() + interval '10 hours' where id = $1", [c.id]);
    expect(await s.feedback.remindDisputes()).toBe(1);
    expect(await s.feedback.remindDisputes()).toBe(0);
    expect((await notesFor(emeka.token))[0]).toMatchObject({ title: `Dispute ${c.ref} needs your side` });
  });

  it("shows refunds Paystack refused so the admin can send them again or mark them done", async () => {
    const { c } = await dispute("full");
    await as("POST", `/v1/admin/complaints/${c.id}/decision`, { type: "full", note: "No-show.", override: true });
    await s.payments.flushRefunds();
    expect(ps.refunds).toHaveLength(1);
    await sql("update payments set refund_state = 'failed' where refund_state is not null");
    const list = (await as("GET", "/v1/admin/refunds")).body.refunds;
    expect(list).toMatchObject([{ amount: 45000, state: "failed", customer: "Ada Okafor" }]);
    expect((await as("GET", "/v1/admin/overview")).body.counts.refunds).toBe(1);

    expect((await as("POST", `/v1/admin/refunds/${list[0].id}`, { action: "retry" })).status).toBe(200);
    await s.payments.flushRefunds();
    expect(ps.refunds).toHaveLength(2);
    expect((await as("GET", "/v1/admin/refunds")).body.refunds).toEqual([]);
    expect((await as("POST", `/v1/admin/refunds/${list[0].id}`, { action: "done_by_hand" })).status).toBe(409);

    await sql("update payments set refund_state = 'pending', refund_attempts = 8 where refund_state is not null");
    expect((await as("GET", "/v1/admin/refunds")).body.refunds[0].state).toBe("gave_up");
    expect((await as("POST", `/v1/admin/refunds/${list[0].id}`, { action: "done_by_hand" })).status).toBe(200);
    expect((await as("GET", "/v1/admin/refunds")).body.refunds).toEqual([]);
  });
});

const notesFor = async (token: string) => (await s.call("GET", "/v1/notifications", { token })).body.items as { title: string }[];
