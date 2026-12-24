import sharp from "sharp";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { fakePaystack, PAYSTACK_KEY } from "./fake-paystack.js";
import { createProvider, next, resetDb, sql, startServer } from "./helpers.js";

/** Photos, services, account, favourites, support, rescheduling, stale requests, emails, team. */
type Server = Awaited<ReturnType<typeof startServer>>;
type Person = Awaited<ReturnType<Server["signIn"]>>;
let s: Server;
let ada: Person;
let emeka: Person;
let boss: { token: string; id: string };
let ps: Awaited<ReturnType<typeof fakePaystack>>;
let png: Buffer;

const ADMIN = "ops@alihome.ng";
const DAY = 86_400_000;
const inDays = (d: number) => new Date(Date.now() + d * DAY).toISOString();
/** Lets the next code be asked for at once (the real wait is a minute). */
const skipCooldown = () => {
  const { data } = s.deps.kv as unknown as { data: Map<string, unknown> };
  for (const k of data.keys()) if (k.endsWith(":m")) data.delete(k);
};
const soon = (ms = 200) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => {
  ps = await fakePaystack();
  png = await sharp({ create: { width: 60, height: 40, channels: 3, background: "#c33" } }).png().toBuffer();
});
afterAll(() => ps.close());

async function adminSignIn(email = ADMIN) {
  await s.call("POST", "/v1/auth/otp/request", { body: { email, role: "admin" } });
  const r = await s.call("POST", "/v1/auth/otp/verify", { body: { email, role: "admin", code: s.mail.last(email) ?? "000000" } });
  return { status: r.status, token: r.body.accessToken as string, id: r.body.user?.id as string };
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

const as = (p: { token: string }, method: string, path: string, body?: unknown) => s.call(method, path, { token: p.token, ...(body !== undefined ? { body } : {}) });
const act = (p: { token: string }, id: string, what: string, body: unknown = {}) => as(p, "POST", `/v1/bookings/${id}/${what}`, body);
const address = async (p = ada) => (await as(p, "POST", "/v1/me/addresses", { label: "Home", line: "14 Admiralty Way, Lekki", short: "Lekki Phase 1", area: "Lekki" })).body.addresses[0].id as string;
const request = async (extra: Record<string, unknown> = {}) =>
  as(ada, "POST", "/v1/bookings", { listingSlug: "deep-home-cleaning", description: "3-bedroom flat, kitchen needs degreasing.", addressId: await address(), date: inDays(3), ...extra });
const quote = (id: string, amount = 45000) => act(emeka, id, "quotation", { amount, date: inDays(4), notes: "Two cleaners.", validHours: 48 });

async function booking(stage: "requested" | "quoted" | "accepted" | "paid" | "done") {
  const b = (await request()).body.booking as { id: string; ref: string };
  if (stage === "requested") return b;
  await quote(b.id);
  if (stage === "quoted") return b;
  await act(ada, b.id, "quotation/respond", { accept: true });
  if (stage === "accepted") return b;
  const { reference } = (await as(ada, "POST", "/v1/payments/initialize", { bookingId: b.id, email: "ada@example.com" })).body;
  const w = ps.signed("charge.success", { reference, status: "success", amount: 4_500_000, currency: "NGN", channel: "card" });
  await s.call("POST", "/v1/webhooks/paystack", { body: w.body, headers: { "x-paystack-signature": w.signature } });
  if (stage === "paid") return b;
  await act(emeka, b.id, "start");
  await act(emeka, b.id, "done");
  return b;
}

describe("photo uploads", () => {
  it("re-encodes to WebP, strips location data and serves it with safe headers", async () => {
    const jpg = await sharp({ create: { width: 3000, height: 1500, channels: 3, background: "#39c" } })
      .withExif({ IFD0: { Copyright: "secret-marker" }, IFD3: { GPSLatitude: "6/1 27/1 0/1" } })
      .jpeg()
      .toBuffer();
    expect(jpg.includes("secret-marker")).toBe(true);
    const up = await s.upload(ada.token, jpg, "image/jpeg");
    expect(up.status).toBe(201);
    expect(up.body.url).toMatch(/^\/v1\/files\/[0-9a-f]{40}\.webp$/);
    const r = await fetch(s.base + up.body.url);
    expect(r.headers.get("content-type")).toBe("image/webp");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    const out = Buffer.from(await r.arrayBuffer());
    expect(out.includes("secret-marker")).toBe(false);
    const meta = await sharp(out).metadata();
    expect(meta).toMatchObject({ format: "webp", width: 1600, height: 800 });
    expect(meta.exif).toBeUndefined();
  });

  it("refuses strangers, other file types, disguised files and oversized bodies", async () => {
    expect((await fetch(s.base + "/v1/uploads", { method: "POST", headers: { "content-type": "image/png" }, body: new Uint8Array(png) })).status).toBe(401);
    expect((await s.upload(ada.token, Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>"), "image/png")).status).toBe(400);
    expect((await s.upload(ada.token, Buffer.from("<html></html>"), "text/html")).status).toBeGreaterThanOrEqual(400);
    expect((await s.upload(ada.token, png.subarray(0, 40))).status).toBe(400);
    // 413, or the connection is dropped before the client finishes sending.
    expect(await s.upload(ada.token, Buffer.alloc(9 * 1024 * 1024)).then((r) => r.status, () => 413)).toBe(413);
    for (const n of ["..%2f..%2fpackage.json", "x.webp", `${"a".repeat(40)}.webp`]) expect((await fetch(`${s.base}/v1/files/${n}`)).status).toBe(404);
  });

  it("accepts only the person's own uploads in bookings and chat", async () => {
    const mine = (await s.upload(ada.token, png)).body.url;
    const theirs = (await s.upload(emeka.token, png)).body.url;
    expect((await request({ photos: [theirs] })).status).toBe(400);
    expect((await request({ photos: ["https://evil.example/x.png"] })).status).toBe(400);
    expect((await request({ photos: ["data:image/png;base64,AAAA"] })).status).toBe(400);
    const ok = await request({ photos: [mine] });
    expect(ok.body.booking.photos).toEqual([mine]);

    const t = (await as(ada, "GET", "/v1/threads")).body.threads[0].id;
    const sock = await s.socket(emeka.token);
    const got = next<{ kind: string; src: string }>(sock, "message:new");
    const chatPhoto = (await s.upload(ada.token, png)).body.url;
    expect((await as(ada, "POST", `/v1/threads/${t}/messages`, { photo: chatPhoto })).status).toBe(201);
    expect(await got).toMatchObject({ kind: "image", src: chatPhoto });
    expect((await as(ada, "POST", `/v1/threads/${t}/messages`, { photo: theirs })).status).toBe(400);
    sock.close();

    const inbox = await as(ada, "GET", "/v1/threads?messages=100");
    expect(inbox.body.messages.at(-1)).toMatchObject({ kind: "image", src: chatPhoto, threadId: t, from: "customer" });
  });

  it("limits uploads per person and clears photos nothing used", async () => {
    const used = (await s.upload(ada.token, png)).body.url;
    const unused = (await s.upload(ada.token, png)).body.url;
    await as(ada, "PATCH", "/v1/me", { avatarUrl: used });
    await sql("update uploads set created_at = now() - interval '25 hours'");
    await s.housekeeping();
    expect((await fetch(s.base + used)).status).toBe(200);
    expect((await fetch(s.base + unused)).status).toBe(404);
    for (let i = 2; i < 60; i++) expect((await s.upload(ada.token, png)).status).toBe(201);
    expect((await s.upload(ada.token, png)).status).toBe(429);
    expect((await s.upload(emeka.token, png)).status).toBe(201);
  });
});

describe("one person with a customer and a provider account", () => {
  it("can't request a quote from, message or be sent an offer by their own provider profile", async () => {
    const own = await s.signIn("08125560193", "customer", "Emeka Nwosu");
    expect((await as(own, "GET", "/v1/me/own-provider")).body.providerId).toBe(emeka.user.id);
    expect((await as(ada, "GET", "/v1/me/own-provider")).body.providerId).toBeNull();
    expect((await as(emeka, "GET", "/v1/me/own-provider")).status).toBe(403);

    const r = await as(own, "POST", "/v1/bookings", { listingSlug: "deep-home-cleaning", description: "3-bedroom flat, kitchen needs degreasing.", addressId: await address(own), date: inDays(3) });
    expect(r.status).toBe(409);
    expect(r.body.error.message).toMatch(/your own provider profile/);
    expect((await as(own, "POST", "/v1/threads", { providerId: emeka.user.id })).status).toBe(409);

    // A conversation from before the rule: it can be read, not written to, and no offer comes out of it.
    const [t] = (await sql("insert into threads (customer_id, provider_id) values ($1, $2) returning id", [own.user.id, emeka.user.id])) as { id: string }[];
    expect((await as(own, "GET", `/v1/threads/${t!.id}/messages`)).status).toBe(200);
    expect((await as(own, "POST", `/v1/threads/${t!.id}/messages`, { text: "Hello me" })).status).toBe(409);
    expect((await as(emeka, "POST", `/v1/threads/${t!.id}/messages`, { text: "Hello me" })).status).toBe(409);
    expect((await as(emeka, "POST", "/v1/bookings/offer", { threadId: t!.id, amount: 20000, date: inDays(4), notes: "", validHours: 48 })).status).toBe(409);

    // The same email counts too, whatever the phone.
    await sql("update users set phone = '+2348000000001', email = 'Emeka@Example.com' where id = $1", [own.user.id]);
    await sql("update users set email = 'emeka@example.com', email_verified_at = now() where id = $1", [emeka.user.id]);
    expect((await as(own, "POST", "/v1/threads", { providerId: emeka.user.id })).status).toBe(409);
    // Someone else books and chats as before.
    expect((await request()).status).toBe(201);
    expect((await as(ada, "POST", "/v1/threads", { providerId: emeka.user.id })).status).toBeLessThan(300);
  });
});

describe("provider services", () => {
  const input = { title: "Move-out cleaning", category: "Cleaning", about: "A full clean before you hand over the keys.", includes: ["Kitchen"], areas: ["Lekki"], photos: [] as string[], submit: true };
  /** With a photo of the work unless the test says otherwise: a service isn't reviewed without one. */
  const save = async (extra: Record<string, unknown> = {}, p: { token: string } = emeka) =>
    as(p, "POST", "/v1/provider/listings", { ...input, photos: [(await s.upload(p.token, png)).body.url], ...extra });
  const catalog = async () => (await s.call("GET", "/v1/catalog/listings")).body.listings.map((l: { title: string }) => l.title);

  it("goes live only after the admin approves, then the provider can edit, pause, resume and delete it", async () => {
    const r = await save();
    expect(r.body.status).toBe("review");
    const l = r.body.listings[0];
    expect(await catalog()).not.toContain("Move-out cleaning");
    expect((await as(emeka, "POST", `/v1/provider/listings/${l.slug}/status`, { status: "live" })).status).toBe(409); // can't approve itself
    expect((await request({ listingSlug: l.slug })).status).toBe(404);
    await soon();
    expect(s.mail.notices.some((n) => n.email === ADMIN && n.subject.includes("waiting for review"))).toBe(true);

    expect((await as(boss, "POST", `/v1/admin/listings/${l.id}/decision`, { approve: true })).status).toBe(200);
    expect(await catalog()).toContain("Move-out cleaning");
    expect((await save({ slug: l.slug, title: "Move-out deep clean" })).body.status).toBe("live");
    expect(await catalog()).toContain("Move-out deep clean");
    expect((await as(boss, "GET", "/v1/admin/listings")).body.listings.find((x: { id: string }) => x.id === l.id).edited).toBe(true);

    for (const [status, shown] of [["paused", false], ["live", true], ["deleted", false]] as const) {
      expect((await as(emeka, "POST", `/v1/provider/listings/${l.slug}/status`, { status })).status).toBe(200);
      expect((await catalog()).includes("Move-out deep clean")).toBe(shown);
    }
    expect((await as(emeka, "POST", `/v1/provider/listings/${l.slug}/status`, { status: "live" })).status).toBe(404);
  });

  it("needs a photo to be sent for review, and shows the provider's before and after photos", async () => {
    const none = await save({ photos: [] });
    expect(none.status).toBe(400);
    expect(none.body.error.message).toMatch(/at least one photo/);
    expect((await save({ photos: [], submit: false })).body.status).toBe("draft");

    const [before, after] = [(await s.upload(emeka.token, png)).body.url, (await s.upload(emeka.token, png)).body.url];
    const theirs = (await s.upload(ada.token, png)).body.url;
    expect((await save({ work: [{ before: theirs, after, caption: "Kitchen" }] })).status).toBe(400);
    expect((await save({ work: [{ before, after, caption: "Call 08031234567" }] })).status).toBe(400);
    expect((await save({ work: Array.from({ length: 7 }, () => ({ before, after, caption: "" })) })).status).toBe(400);

    const r = await save({ work: [{ before, after, caption: "Kitchen after a move-out clean" }] });
    expect(r.body.status).toBe("review");
    const l = r.body.listings.find((x: { status: string }) => x.status === "review");
    expect(l.work).toEqual([{ before, after, caption: "Kitchen after a move-out clean" }]);
    await as(boss, "POST", `/v1/admin/listings/${l.id}/decision`, { approve: true });
    const shown = (await s.call("GET", `/v1/catalog/listings/${l.slug}`)).body.listing;
    expect(shown.work).toEqual([{ before, after, caption: "Kitchen after a move-out clean" }]);
    // The photos stay the provider's on a later save, and can be taken off again.
    expect((await save({ slug: l.slug, photos: l.photos, work: [{ before, after, caption: "Kitchen" }] })).body.status).toBe("live");
    expect((await save({ slug: l.slug, photos: l.photos, work: [] })).body.listings.find((x: { id: string }) => x.id === l.id).work).toEqual([]);
  });

  it("rejecting needs a reason the provider sees, and a rejected service goes back to review", async () => {
    const l = (await save()).body.listings[0];
    expect((await as(boss, "POST", `/v1/admin/listings/${l.id}/decision`, { approve: false })).status).toBe(400);
    await as(boss, "POST", `/v1/admin/listings/${l.id}/decision`, { approve: false, note: "Add real photos" });
    const mine = (await as(emeka, "GET", "/v1/provider/listings")).body.listings.find((x: { id: string }) => x.id === l.id);
    expect(mine).toMatchObject({ status: "rejected", reviewNote: "Add real photos" });
    expect((await save({ slug: l.slug })).body.status).toBe("review");
  });

  it("refuses contact details, other people's services and customers", async () => {
    expect((await save({ about: "Call me on 08031234567 for a better price" })).status).toBe(400);
    expect((await save({ submit: true, areas: [] })).status).toBe(400);
    expect((await save({}, ada)).status).toBe(403);
    await createProvider("+2348099990000", "Other Provider");
    const other = await s.signIn("08099990000", "provider");
    expect((await save({ slug: "deep-home-cleaning" }, other)).status).toBe(404);
    expect((await as(other, "POST", "/v1/provider/listings/deep-home-cleaning/status", { status: "deleted" })).status).toBe(404);
  });

  it("availability hides the services, and requests respect working days", async () => {
    expect((await as(emeka, "PATCH", "/v1/me", { available: false })).body.user.available).toBe(false);
    expect(await catalog()).toEqual([]);
    expect((await request()).status).toBe(409);
    const date = new Date(Date.now() + 3 * DAY);
    date.setUTCHours(9, 0, 0, 0);
    const days = Array.from({ length: 7 }, (_, i) => i !== (date.getUTCDay() + 6) % 7);
    await as(emeka, "PATCH", "/v1/me", { available: true, days });
    const r = await request({ date: date.toISOString() });
    expect(r.status).toBe(400);
    expect(r.body.error.message).toMatch(/doesn't work on/);
    expect((await request({ date: new Date(date.getTime() + DAY).toISOString() })).status).toBe(201);
  });
});

describe("account", () => {
  it("saves name, photo and switches, and can't set anything else", async () => {
    const r = await as(ada, "PATCH", "/v1/me", { name: "Ada N. Okafor", prefs: { email: false }, available: false, role: "admin", status: "active", phone: "+2348000000000" });
    expect(r.body.user).toMatchObject({ name: "Ada N. Okafor", role: "customer", phone: "+2348034127790", prefs: { email: false, offers: true }, available: true });
    expect((await as(ada, "PATCH", "/v1/me", { name: "Ada 08031234567" })).status).toBe(400);
    expect((await as(ada, "PATCH", "/v1/me", { avatarUrl: "https://evil.example/a.png" })).status).toBe(400);
  });

  it("changes an email only with the code sent to it, and a sign-in code can't be used for that", async () => {
    const email = "ada.new@example.com";
    expect((await as(ada, "POST", "/v1/me/contact/request", { email })).status).toBe(202);
    const code = s.mail.last(email)!;
    expect((await as(emeka, "POST", "/v1/me/contact/verify", { email, code })).status).toBe(400); // someone else's code
    expect((await s.call("POST", "/v1/auth/otp/verify", { body: { email, code, name: "Eve" } })).status).toBe(400); // not a sign-in code
    expect((await as(ada, "POST", "/v1/me/contact/verify", { email, code: code === "111111" ? "222222" : "111111" })).status).toBe(400);
    expect((await as(ada, "POST", "/v1/me/contact/verify", { email, code })).body.user.email).toBe(email);
    expect((await as(ada, "POST", "/v1/me/contact/verify", { email, code })).status).toBe(400); // once only
    skipCooldown();
    expect((await s.signInEmail(email)).user.id).toBe(ada.user.id);

    // The old address is warned, and a taken one is refused after the code.
    await as(ada, "POST", "/v1/me/contact/request", { email: "ada.third@example.com" });
    await as(ada, "POST", "/v1/me/contact/verify", { email: "ada.third@example.com", code: s.mail.last("ada.third@example.com") });
    await soon();
    expect(s.mail.notices.some((n) => n.email === email && n.subject.includes("sign-in details"))).toBe(true);
    const bola = await s.signInEmail("bola@example.com", "Bola");
    skipCooldown();
    await as(bola, "POST", "/v1/me/contact/request", { email: "ada.third@example.com" });
    expect((await as(bola, "POST", "/v1/me/contact/verify", { email: "ada.third@example.com", code: s.mail.last("ada.third@example.com") })).status).toBe(409);
  });

  it("signs out everywhere at once, sockets included", async () => {
    const sock = await s.socket(ada.token);
    const gone = new Promise((r) => sock.once("disconnect", r));
    await as(ada, "POST", "/v1/me/logout-all");
    await gone;
    expect((await as(ada, "GET", "/v1/me")).status).toBe(401);
    expect((await s.call("POST", "/v1/auth/refresh", { headers: { cookie: ada.cookie, "x-requested-with": "alihome" } })).status).toBe(401);
    await expect(s.socket(ada.token)).rejects.toBeTruthy();
  });

  it("a suspended account stops working at once", async () => {
    expect((await as(emeka, "GET", "/v1/me")).status).toBe(200);
    await as(boss, "POST", `/v1/admin/users/${emeka.user.id}/status`, { status: "suspended", note: "Checking documents" });
    expect((await as(emeka, "GET", "/v1/me")).status).toBe(401);
    expect((await as(emeka, "GET", "/v1/provider/wallet")).status).toBe(401);
  });

  it("deletes an account only when nothing is open, and keeps no personal data", async () => {
    const b = await booking("paid");
    expect((await as(ada, "POST", "/v1/me/delete", {})).status).toBe(400);
    expect((await as(ada, "POST", "/v1/me/delete", { confirm: "DELETE" })).status).toBe(409);
    expect((await as(emeka, "POST", "/v1/me/delete", { confirm: "DELETE" })).status).toBe(409);
    await act(ada, b.id, "cancel", { reason: "Changed my plans" });
    expect((await as(ada, "POST", "/v1/me/delete", { confirm: "DELETE" })).status).toBe(200);
    expect((await as(ada, "GET", "/v1/me")).status).toBe(401);
    const [u] = await sql("select * from users where id = $1", [ada.user.id]);
    expect(u).toMatchObject({ name: "Former customer", phone: null, email: null, avatar_url: null });
    expect(await sql("select 1 from addresses where user_id = $1", [ada.user.id])).toEqual([]);
    expect((await as(emeka, "GET", `/v1/bookings/${b.id}`)).body.booking.customer.name).toBe("Former customer");
    skipCooldown();
    // The number is free again: signing in makes a new, empty account.
    expect((await s.signIn("08034127790", "customer", "Ada Again")).user.id).not.toBe(ada.user.id);
  });

  it("a provider with money in the wallet can't delete the account; an empty one disappears from the site", async () => {
    const b = await booking("done");
    await act(ada, b.id, "confirm");
    const r = await as(emeka, "POST", "/v1/me/delete", { confirm: "DELETE" });
    expect(r.status).toBe(409);
    expect(r.body.error.message).toMatch(/wallet/);
    await createProvider("+2348099990000", "Other Provider");
    const other = await s.signIn("08099990000", "provider");
    await sql("insert into listings (slug, provider_id, title, category, live, status, reviewed_at) values ('other', $1, 'Other', 'Cleaning', true, 'live', now())", [other.user.id]);
    expect((await as(other, "POST", "/v1/me/delete", { confirm: "DELETE" })).status).toBe(200);
    expect((await s.call("GET", "/v1/catalog/listings")).body.listings.map((l: { slug: string }) => l.slug)).toEqual(["deep-home-cleaning"]);
  });

  it("keeps favourites per person", async () => {
    expect((await as(ada, "PUT", "/v1/me/favorites/deep-home-cleaning")).body.favorites).toEqual(["deep-home-cleaning"]);
    expect((await as(ada, "PUT", "/v1/me/favorites/deep-home-cleaning")).body.favorites).toHaveLength(1);
    expect((await as(ada, "PUT", "/v1/me/favorites/nope")).status).toBe(404);
    expect((await as(emeka, "GET", "/v1/me/favorites")).status).toBe(403);
    expect((await as(ada, "DELETE", "/v1/me/favorites/deep-home-cleaning")).body.favorites).toEqual([]);
  });
});

describe("bookings: changes of plan", () => {
  it("a customer can't accept a price they haven't seen", async () => {
    const b = await booking("quoted");
    const old = (await as(ada, "GET", `/v1/bookings/${b.id}`)).body.booking.quotation.ref;
    const updated = (await quote(b.id, 60000)).body.booking.quotation;
    expect(updated.ref).not.toBe(old);
    expect((await act(ada, b.id, "quotation/respond", { accept: true, quotationRef: old })).status).toBe(409);
    expect((await act(ada, b.id, "quotation/respond", { accept: true, quotationRef: updated.ref })).body.booking.quotation.amount).toBe(60000);
  });

  it("an expired quotation can be sent again", async () => {
    const b = await booking("quoted");
    await sql("update bookings set quotation = jsonb_set(quotation, '{sentAt}', to_jsonb((now() - interval '3 days')::text)) where id = $1", [b.id]);
    expect((await act(ada, b.id, "quotation/respond", { accept: true })).status).toBe(410);
    expect((await quote(b.id)).status).toBe(200);
    expect((await act(ada, b.id, "quotation/respond", { accept: true })).status).toBe(200);
  });

  it("a provider who cancels a paid job gives the customer everything back", async () => {
    const b = await booking("paid");
    const r = await act(emeka, b.id, "cancel", { reason: "My van broke down" });
    expect(r.body.booking.status).toBe("cancelled");
    await s.payments.flushRefunds();
    expect(ps.refunds).toEqual([expect.objectContaining({ amount: 4_500_000 })]);
    expect((await as(emeka, "GET", "/v1/provider/wallet")).body).toMatchObject({ available: 0, held: 0 });
    const started = await booking("paid");
    await act(emeka, started.id, "start");
    expect((await act(emeka, started.id, "cancel", { reason: "Too late now" })).status).toBe(409);
  });

  it("moves a booked job only when the other side accepts", async () => {
    const b = await booking("paid");
    const before = (await as(ada, "GET", `/v1/bookings/${b.id}`)).body.booking.date;
    const to = inDays(6);
    expect((await act(ada, b.id, "reschedule", { date: inDays(-1) })).status).toBe(400);
    expect((await act(ada, b.id, "reschedule", { date: to, note: "I travel that day" })).body.booking).toMatchObject({ date: before, reschedule: { by: "customer", date: to } });
    expect((await act(ada, b.id, "reschedule/respond", { accept: true })).status).toBe(409); // not your own
    const r = await act(emeka, b.id, "reschedule/respond", { accept: true });
    expect(r.body.booking.date).toBe(to);
    expect(r.body.booking.reschedule).toBeUndefined();
    expect((await act(emeka, b.id, "reschedule/respond", { accept: true })).status).toBe(409);
    const eve = await s.signIn("08055550000", "customer", "Eve");
    expect((await act(eve, b.id, "reschedule", { date: to })).status).toBe(404);
  });

  it("closes requests nobody finished after 7 days, once", async () => {
    const asked = await booking("requested");
    const unpaid = await booking("accepted");
    const fresh = await booking("requested");
    await sql("update bookings set updated_at = now() - interval '8 days' where id = any($1)", [[asked.id, unpaid.id]]);
    expect(await s.bookings.expireStale()).toBe(2);
    expect(await s.bookings.expireStale()).toBe(0);
    const status = async (id: string) => (await as(ada, "GET", `/v1/bookings/${id}`)).body.booking.status;
    expect([await status(asked.id), await status(unpaid.id), await status(fresh.id)]).toEqual(["declined", "cancelled", "requested"]);
  });

  it("shows the desk paid jobs that were started and forgotten", async () => {
    const b = await booking("paid");
    await act(emeka, b.id, "start");
    expect((await as(boss, "GET", "/v1/admin/overview")).body.stuck).toEqual([]);
    await sql("update bookings set updated_at = now() - interval '9 days' where id = $1", [b.id]);
    expect((await as(boss, "GET", "/v1/admin/overview")).body.stuck).toMatchObject([{ ref: b.ref }]);
  });
});

describe("support", () => {
  it("answers signed-in people in the app and visitors by email, and keeps conversations private", async () => {
    const t = (await as(ada, "POST", "/v1/support", { topic: "Payments", message: "My card was charged twice." })).body.ticket;
    expect(t.ref).toMatch(/^AH-SP-\d+$/);
    const eve = await s.signIn("08055550000", "customer", "Eve");
    expect((await as(eve, "GET", "/v1/support")).body.tickets).toEqual([]);
    expect((await as(eve, "POST", `/v1/support/${t.id}/messages`, { text: "Let me in" })).status).toBe(404);
    await as(boss, "POST", `/v1/admin/tickets/${t.id}`, { text: "We refunded one of them.", open: false });
    expect((await as(ada, "GET", "/v1/support")).body.tickets[0]).toMatchObject({ open: false, messages: [{ from: "user" }, { from: "admin", text: "We refunded one of them." }] });
    expect((await as(ada, "POST", `/v1/support/${t.id}/messages`, { text: "Thank you" })).body.ticket.open).toBe(true);
    expect((await as(ada, "GET", "/v1/notifications")).body.items[0].href).toBe("/support");

    expect((await s.call("POST", "/v1/support", { body: { topic: "Other", message: "Do you cover Abuja yet?" } })).status).toBe(400);
    const v = await s.call("POST", "/v1/support", { body: { topic: "Other", message: "Do you cover Abuja yet?", name: "Visitor", email: "visitor@example.com" } });
    expect(v.status).toBe(201);
    await as(boss, "POST", `/v1/admin/tickets/${v.body.ticket.id}`, { text: "Soon!" });
    await soon();
    expect(s.mail.notices.some((n) => n.email === "visitor@example.com" && n.text.includes("Soon!"))).toBe(true);
  });

  it("limits how much one person or address can send", async () => {
    const send = () => s.call("POST", "/v1/support", { body: { topic: "Other", message: "Hello there, testing.", name: "Visitor", email: "visitor@example.com" } });
    for (let i = 0; i < 5; i++) expect((await send()).status).toBe(201);
    expect((await send()).status).toBe(429);
  });
});

describe("emails", () => {
  it("copies notifications to a verified email unless switched off, and mentions unread chats once", async () => {
    const ngozi = await s.signInEmail("ngozi@example.com", "Ngozi Ibe");
    const addressId = await address(ngozi);
    const b = (await as(ngozi, "POST", "/v1/bookings", { listingSlug: "deep-home-cleaning", description: "Two rooms and a kitchen.", addressId, date: inDays(3) })).body.booking;
    await quote(b.id);
    await soon();
    const got = () => s.mail.notices.filter((n) => n.email === "ngozi@example.com");
    expect(got().map((n) => n.subject)).toEqual(["Emeka sent a quotation"]);

    const t = (await as(ngozi, "GET", "/v1/threads")).body.threads[0].id;
    await as(ngozi, "POST", `/v1/threads/${t}/read`);
    await as(emeka, "POST", `/v1/threads/${t}/messages`, { text: "Do you have a generator?" });
    expect(await s.notes.nudgeUnread()).toBe(0); // too soon
    await sql("update threads set last_message_at = now() - interval '11 minutes', customer_read_at = now() - interval '20 minutes'");
    await sql("update messages set created_at = now() - interval '11 minutes'");
    expect(await s.notes.nudgeUnread()).toBe(1);
    expect(await s.notes.nudgeUnread()).toBe(0);
    expect(got().at(-1)!.subject).toBe("New message from Emeka Nwosu");
    expect(got().at(-1)!.text).not.toContain("generator");

    const n = got().length;
    await as(ngozi, "PATCH", "/v1/me", { prefs: { email: false } });
    await quote(b.id, 50000);
    await soon();
    expect(got()).toHaveLength(n);
  });
});

describe("admin desk", () => {
  it("adds and removes admins; a removed one is out at once, and nobody can remove themselves", async () => {
    const r = await as(boss, "POST", "/v1/admin/team", { name: "Ngozi Desk", email: "Ngozi.Desk@alihome.ng" });
    expect(r.status).toBe(201);
    expect((await as(boss, "POST", "/v1/admin/team", { name: "Ngozi Desk", email: "ngozi.desk@alihome.ng" })).status).toBe(409);
    const ngozi = await adminSignIn("ngozi.desk@alihome.ng");
    expect(ngozi.status).toBe(200);
    expect((await as(boss, "DELETE", `/v1/admin/team/${boss.id}`)).status).toBe(409);
    expect((await as(boss, "DELETE", `/v1/admin/team/${ngozi.id}`)).body.team).toHaveLength(1);
    expect((await as(ngozi, "GET", "/v1/admin/overview")).status).toBe(401);
    expect((await as(boss, "DELETE", `/v1/admin/team/${ada.user.id}`)).status).toBe(404);
  });

  it("announces to the right people, skips those who opted out, and refuses outside links", async () => {
    const eve = await s.signIn("08055550000", "customer", "Eve");
    await as(eve, "PATCH", "/v1/me", { prefs: { offers: false } });
    const send = (extra: Record<string, unknown> = {}) => as(boss, "POST", "/v1/admin/announcements", { to: "customers", title: "December offer", body: "10% off cleaning this week", href: "/services", ...extra });
    for (const href of ["https://evil.example", "//evil.example", "javascript:alert(1)"]) expect((await send({ href })).status).toBe(400);
    expect((await send()).body).toEqual({ sent: 1 });
    const titles = async (p: Person) => (await as(p, "GET", "/v1/notifications")).body.items.map((n: { title: string }) => n.title);
    expect(await titles(ada)).toContain("December offer");
    expect(await titles(eve)).not.toContain("December offer");
    expect(await titles(emeka)).not.toContain("December offer");
    for (let i = 0; i < 4; i++) await send();
    expect((await send()).status).toBe(409);
  });

  it("shows the full bank account only while a withdrawal waits, and alerts the desk", async () => {
    const b = await booking("done");
    await act(ada, b.id, "confirm");
    const bank = await as(emeka, "POST", "/v1/provider/banks", { bankCode: "058", accountNumber: "0123456789" });
    const bankId = (await as(emeka, "GET", "/v1/provider/banks")).body.accounts[0].id;
    expect(JSON.stringify(bank.body)).not.toContain("0123456789");
    expect((await as(emeka, "POST", "/v1/provider/withdrawals", { amount: 20000, bankId })).status).toBe(201);
    const list = async () => (await as(boss, "GET", "/v1/admin/withdrawals")).body.withdrawals[0];
    const w = await list();
    expect(w.account).toEqual({ bank: "Guaranty Trust Bank", number: "0123456789", holder: "EMEKA NWOSU" });
    await soon();
    expect(s.mail.notices.some((n) => n.email === ADMIN && n.subject.startsWith("Withdrawal"))).toBe(true);
    await as(boss, "POST", `/v1/admin/withdrawals/${w.id}`, { status: "paid" });
    expect((await list()).account).toBeUndefined();
  });
});

describe("every admin route", () => {
  it("refuses visitors, customers and providers", async () => {
    const id = "00000000-0000-4000-8000-000000000000";
    const admin = s.routes.filter((r) => r.includes(" /v1/admin/"));
    expect(admin.length).toBeGreaterThan(25);
    for (const r of admin) {
      const [method, path] = r.replace("{id}", id).split(" ") as [string, string];
      const body = method === "GET" || method === "DELETE" ? undefined : {};
      expect([r, (await s.call(method, path, { body })).status]).toEqual([r, 401]);
      expect([r, (await s.call(method, path, { body, token: ada.token })).status]).toEqual([r, 403]);
      expect([r, (await s.call(method, path, { body, token: emeka.token })).status]).toEqual([r, 403]);
    }
  });

  it("every route outside the public list needs a sign-in", async () => {
    const open = ["/health", "/ready", "/v1/auth/", "/v1/catalog/", "/v1/files/", "/v1/webhooks/", "/v1/provider-applications", "POST /v1/support", "GET /v1/push/key"];
    for (const r of s.routes.filter((x) => !open.some((o) => (o.includes(" ") ? x === o : x.includes(` ${o}`))))) {
      const [method, path] = r.replace(/\{\w+\}/g, "00000000-0000-4000-8000-000000000000").split(" ") as [string, string];
      expect([r, (await s.call(method, path, { body: method === "GET" || method === "DELETE" ? undefined : {} })).status]).toEqual([r, 401]);
    }
  });
});

describe("rate limits", () => {
  it("caps requests per signed-in person at 300 a minute without touching others", async () => {
    const codes = new Map<number, number>();
    for (let i = 0; i < 31; i++) for (const r of await Promise.all(Array.from({ length: 10 }, () => as(ada, "GET", "/v1/me/favorites")))) codes.set(r.status, (codes.get(r.status) ?? 0) + 1);
    expect(codes.get(200)).toBe(300);
    expect(codes.get(429)).toBe(10);
    expect((await as(emeka, "GET", "/v1/me")).status).toBe(200);
  });
});
