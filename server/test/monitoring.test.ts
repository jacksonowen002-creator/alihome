import { createECDH, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { generateVAPIDKeys } from "web-push";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { inspect, splitPhone } from "../src/lib/contact.js";
import { loadConfig } from "../src/config.js";
import { createWebPush, isPushEndpoint } from "../src/modules/push/service.js";
import { fakePaystack, PAYSTACK_KEY } from "./fake-paystack.js";
import { createProvider, resetDb, sql, startServer } from "./helpers.js";

/** Push notifications, automatic reminders and the admin's chat monitoring. */
type Server = Awaited<ReturnType<typeof startServer>>;
type Person = Awaited<ReturnType<Server["signIn"]>>;
let s: Server;
let ada: Person;
let emeka: Person;
let boss: { token: string; id: string };
let ps: Awaited<ReturnType<typeof fakePaystack>>;
const ADMIN = "ops@alihome.ng";
const HOUR = 3_600_000;
const soon = (ms = 120) => new Promise((r) => setTimeout(r, ms));
/** Tomorrow at noon in Lagos, so reminders that wait for the daytime run. */
const noon = () => new Date(new Date(Date.now() + 24 * HOUR).setUTCHours(11, 0, 0, 0));
const from = (t: Date, h: number) => new Date(t.getTime() + h * HOUR).toISOString();

beforeAll(async () => void (ps = await fakePaystack()));
afterAll(() => ps.close());
beforeEach(async () => {
  await resetDb();
  ps.txs.clear();
  s = await startServer({ PAYSTACK_SECRET_KEY: PAYSTACK_KEY, PAYSTACK_BASE_URL: ps.url });
  await createProvider();
  await sql("insert into users (role, email, email_verified_at, name) values ('admin', $1, now(), 'Ernest Eke')", [ADMIN]);
  ada = await s.signIn("08034127790", "customer", "Ada Okafor");
  emeka = await s.signIn("08125560193", "provider");
  await sql("insert into listings (slug, provider_id, title, category, live, status, reviewed_at, areas) values ('deep-home-cleaning', $1, 'Deep home cleaning', 'Cleaning', true, 'live', now(), '{Lekki}')", [emeka.user.id]);
  await s.call("POST", "/v1/auth/otp/request", { body: { email: ADMIN, role: "admin" } });
  const r = await s.call("POST", "/v1/auth/otp/verify", { body: { email: ADMIN, role: "admin", code: s.mail.last(ADMIN)! } });
  boss = { token: r.body.accessToken, id: r.body.user.id };
});
afterEach(() => s.close());

const as = (p: { token: string }, method: string, path: string, body?: unknown) => s.call(method, path, { token: p.token, ...(body !== undefined ? { body } : {}) });
const thread = async () => (await as(ada, "POST", "/v1/threads", { providerId: emeka.user.id })).body.id as string;
const say = (p: Person, t: string, text: string) => as(p, "POST", `/v1/threads/${t}/messages`, { text });
const notesOf = async (p: Person) => (await as(p, "GET", "/v1/notifications")).body.items as { title: string; href: string }[];
const device = (n: string) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${n}`, keys: { p256dh: "B".repeat(87), auth: "a".repeat(22) } });
async function booking() {
  const addressId = (await as(ada, "POST", "/v1/me/addresses", { label: "Home", line: "14 Admiralty Way, Lekki", short: "Lekki Phase 1", area: "Lekki" })).body.addresses[0].id;
  return (await as(ada, "POST", "/v1/bookings", { listingSlug: "deep-home-cleaning", description: "3-bedroom flat, kitchen needs degreasing.", addressId, date: from(new Date(), 72) })).body.booking as { id: string };
}
const quote = (id: string, validHours = 48) => as(emeka, "POST", `/v1/bookings/${id}/quotation`, { amount: 45000, date: from(new Date(), 96), notes: "Two cleaners.", validHours });
const put = (id: string, set: string, params: unknown[] = []) => sql(`update bookings set ${set} where id = $1`, [id, ...params]);

describe("what counts as suspicious", () => {
  it.each([
    ["Call me on 0803 412 7790", ["phone"]],
    ["0 8 0 3 4 1 2 7 7 9 0", ["phone"]],
    ["my number is oh eight zero three four one two seven seven nine zero", ["phone"]],
    ["+234 803 412 7790", ["phone"]],
    ["ada@gmail.com", ["email"]],
    ["ada (at) gmail", ["email"]],
    ["GTB 0123456789", ["bank"]],
    ["Please pay me directly, it's cheaper", ["pay_outside"]],
    ["You can transfer to my account", ["pay_outside"]],
    ["let's do it outside the app", ["pay_outside"]],
    ["Cash only please", ["pay_outside"]],
    ["add me on WhatsApp", ["other_app"]],
    ["see https://evil.example/x", ["link"]],
  ])("%s", (text, reasons) => expect(inspect(text)).toEqual(reasons));

  it.each([
    "See you at 9am",
    "I can't accept cash or direct transfers.",
    "Please pay in the Alihome app to book this job. Alihome holds the money until you confirm the work. I can't accept cash or direct transfers.",
    "Never pay me outside Alihome",
    "I've paid ₦45,000 in Alihome for AH-BK-1100. Alihome holds it until the job is done.",
    "The flat is 120 sqm, built 2019, 3 bedrooms",
    "Please send the photos directly here",
    "My budget is 45000 to 60000",
    "https://www.alihome.ng/services",
    "I will be there from 10 to 12, gate code 4471",
  ])("lets through: %s", (text) => expect(inspect(text)).toEqual([]));

  it("sees a number sent in pieces", () => {
    expect(splitPhone(["0803", "412", "7790"])).toBe(true);
    expect(splitPhone(["45000", "60000"])).toBe(false);
  });
});

describe("chat monitoring", () => {
  it("shows open flags, the whole chat and the reasons; records who read it; closing clears the count", async () => {
    const t = await thread();
    await say(ada, t, "Hello, are you free on Friday?");
    for (const x of ["0803", "412", "7790"]) await say(emeka, t, x);
    await say(emeka, t, "Pay me directly to my account, it's cheaper");
    await soon();
    expect(s.mail.notices.filter((n) => n.subject === "A chat needs a look")).toHaveLength(1);
    expect(s.mail.notices.find((n) => n.subject === "A chat needs a look")!.text).not.toContain("cheaper");

    const open = (await as(boss, "GET", "/v1/admin/chats")).body.chats;
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({ id: t, open: 2, total: 5, serious: true, customer: { name: "Ada Okafor", flags: 0 }, provider: { name: "Emeka Nwosu", flags: 2 } });
    expect(open[0].reasons.sort()).toEqual(["pay_outside", "phone"]);
    expect((await as(boss, "GET", "/v1/admin/overview")).body.counts.flagged).toBe(2);

    const c = (await as(boss, "GET", `/v1/admin/chats/${t}`)).body.chat;
    await as(boss, "GET", `/v1/admin/chats/${t}`);
    expect(c.messages).toHaveLength(5);
    expect(c.messages.at(-1).flag).toMatchObject({ reasons: ["pay_outside"], outcome: null });
    expect(await sql("select text from admin_log where action = 'chat.view'")).toHaveLength(1);

    expect((await as(boss, "POST", `/v1/admin/chats/${t}/review`, { outcome: "warned" })).status).toBe(400);
    expect((await as(boss, "POST", `/v1/admin/chats/${t}/review`, { outcome: "warned", who: "provider", note: "Keep payments in Alihome." })).status).toBe(200);
    expect((await notesOf(emeka))[0]).toMatchObject({ title: "A reminder from Alihome" });
    expect((await notesOf(ada)).some((n) => n.title === "A reminder from Alihome")).toBe(false);
    expect((await as(boss, "GET", "/v1/admin/chats")).body.chats).toEqual([]);
    expect((await as(boss, "GET", "/v1/admin/overview")).body.counts.flagged).toBe(0);
    expect((await as(boss, "GET", "/v1/admin/chats?view=all&q=emeka")).body.chats).toHaveLength(1);
    expect((await as(boss, "GET", "/v1/admin/chats?view=all&q=%25")).body.chats).toHaveLength(0);
  });

  it("is for admins only", async () => {
    const t = await thread();
    for (const p of [ada, emeka]) {
      expect((await as(p, "GET", "/v1/admin/chats")).status).toBe(403);
      expect((await as(p, "GET", `/v1/admin/chats/${t}`)).status).toBe(403);
      expect((await as(p, "POST", `/v1/admin/chats/${t}/review`, { outcome: "ok" })).status).toBe(403);
    }
    expect((await s.call("GET", "/v1/admin/chats")).status).toBe(401);
  });
});

describe("push notifications", () => {
  it("accepts only the browsers' push services", () => {
    for (const u of ["https://fcm.googleapis.com/fcm/send/x", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://wns2-by3p.notify.windows.com/w/?token=x", "https://web.push.apple.com/x"]) expect(isPushEndpoint(u)).toBe(true);
    for (const u of ["http://fcm.googleapis.com/x", "https://127.0.0.1/x", "https://evil.example/x", "https://fcm.googleapis.com.evil.example/x", "https://fcm.googleapis.com:8443/x", "https://a@fcm.googleapis.com/x", "nope"]) expect(isPushEndpoint(u)).toBe(false);
  });

  it("sends notifications and chat messages to the person's devices, without the chat text", async () => {
    expect((await s.call("POST", "/v1/push/subscriptions", { body: device("a") })).status).toBe(401);
    expect((await as(emeka, "POST", "/v1/push/subscriptions", { ...device("a"), endpoint: "https://169.254.169.254/latest" })).status).toBe(400);
    expect((await as(emeka, "POST", "/v1/push/subscriptions", device("emeka"))).status).toBe(204);
    const b = await booking();
    await soon();
    expect(s.push.sent.map((x) => x.endpoint)).toEqual([device("emeka").endpoint]);
    expect(s.push.sent[0]!.href).toContain(b.id);

    s.push.sent = [];
    const t = await thread();
    await say(ada, t, "The gate code is 4471");
    await say(ada, t, "See you");
    await soon();
    expect(s.push.sent).toHaveLength(1);
    expect(s.push.sent[0]).toMatchObject({ title: "Ada Okafor", href: `/provider/messages?with=${ada.user.id}` });
    expect(JSON.stringify(s.push.sent)).not.toContain("4471");
  });

  it("stops after signing out of push, signing out everywhere, or the browser dropping it; a shared phone follows the last person", async () => {
    const count = async () => (await sql("select user_id from push_subscriptions")).map((r) => r.user_id);
    await as(emeka, "POST", "/v1/push/subscriptions", device("shared"));
    await as(ada, "POST", "/v1/push/subscriptions", device("shared"));
    expect(await count()).toEqual([ada.user.id]);
    await as(emeka, "POST", "/v1/push/unsubscribe", { endpoint: device("shared").endpoint });
    expect(await count()).toHaveLength(1); // not his
    await as(ada, "POST", "/v1/push/unsubscribe", { endpoint: device("shared").endpoint });
    expect(await count()).toHaveLength(0);

    await as(emeka, "POST", "/v1/push/subscriptions", device("old"));
    s.push.gone.add(device("old").endpoint);
    await booking();
    await soon();
    expect(await count()).toHaveLength(0);

    await as(ada, "POST", "/v1/push/subscriptions", device("phone"));
    await as(ada, "POST", "/v1/me/logout-all");
    expect(await count()).toHaveLength(0);
  });

  it("loads the real library with real keys, and reports a delivery failure instead of hiding it", async () => {
    const k = generateVAPIDKeys();
    const real = createWebPush({ ...s.deps.config, VAPID_PUBLIC_KEY: k.publicKey, VAPID_PRIVATE_KEY: k.privateKey })!;
    expect(real.publicKey).toMatch(/^[\w-]{87}$/);
    const ecdh = createECDH("prime256v1");
    ecdh.generateKeys();
    const to = { endpoint: "https://127.0.0.1:1/nobody", p256dh: ecdh.getPublicKey("base64url"), auth: randomBytes(16).toString("base64url") };
    await expect(real.send(to, { title: "t", body: "b", href: "/", tag: "x" })).rejects.toThrow(/ECONNREFUSED/);
  });

  it("is off without keys", async () => {
    expect(createWebPush(s.deps.config)).toBeNull();
    expect(() => loadConfig({ DATABASE_URL: "postgres://x/y", JWT_SECRET: "x".repeat(44), HASH_PEPPER: "x".repeat(32), VAPID_PUBLIC_KEY: "B".repeat(87) })).toThrow(/VAPID/);
  });
});

describe("reminders", () => {
  const titles = async (p: Person) => (await notesOf(p)).map((n) => n.title);

  it("nudges for an answer, an ending quotation and a payment, once each, in the daytime", async () => {
    const t = noon();
    const b = await booking();
    const night = new Date(t.getTime() + 11 * HOUR); // 23:00 in Lagos
    expect(await s.bookings.remindDue(night)).toBe(0);
    expect(await s.bookings.remindDue(t)).toBe(1);
    expect(await s.bookings.remindDue(t)).toBe(0);
    expect((await titles(emeka))[0]).toBe("Ada is waiting for your quote");

    await quote(b.id, 48);
    const ends = new Date(Date.now() + 48 * HOUR);
    const day2 = new Date(new Date(ends.getTime() - 6 * HOUR).getTime());
    const hour = (day2.getUTCHours() + 1) % 24;
    const at = hour >= 8 && hour < 21 ? day2 : new Date(ends.getTime() - (hour < 8 ? 1 : 11) * HOUR);
    const h2 = (at.getUTCHours() + 1) % 24;
    if (h2 >= 8 && h2 < 21) {
      expect(await s.bookings.remindDue(at)).toBe(1);
      expect((await titles(ada))[0]).toBe("Your quotation ends soon");
    }

    await as(ada, "POST", `/v1/bookings/${b.id}/quotation/respond`, { accept: true });
    expect(await s.bookings.remindDue(t)).toBe(1);
    expect(await s.bookings.remindDue(t)).toBe(0);
    expect((await titles(ada))[0]).toBe("Pay to keep your booking");
    await put(b.id, "updated_at = $2", [from(t, -145)]);
    expect(await s.bookings.remindDue(t)).toBe(1);
    expect((await titles(ada))[0]).toBe("Last day to pay");
  });

  it("tells both sides the day before and two hours before, again after the job moves, and not twice from two servers", async () => {
    const t = noon();
    const b = await booking();
    await put(b.id, "status = 'scheduled', date = $2", [from(t, 24)]);
    const [x, y] = await Promise.all([s.bookings.remindDue(t), s.bookings.remindDue(t)]);
    expect(x + y).toBe(1);
    expect((await titles(ada))[0]).toBe("Your job is tomorrow");
    expect((await titles(emeka))[0]).toBe("You have a job tomorrow");
    await put(b.id, "date = $2", [from(t, 26)]);
    expect(await s.bookings.remindDue(t)).toBe(1);
    expect(await s.bookings.remindDue(new Date(t.getTime() + 24.5 * HOUR))).toBe(1);
    expect((await titles(ada))[0]).toMatch(/^Emeka comes at /);
    // The day passes and nobody pressed Start.
    expect(await s.bookings.remindDue(new Date(t.getTime() + 29 * HOUR))).toBe(1);
    expect((await titles(emeka))[0]).toBe("Did this job start?");
  });

  it("asks the provider to finish and the customer to check before the money moves", async () => {
    const t = noon();
    const b = await booking();
    await put(b.id, "status = 'in_progress', updated_at = $2", [from(t, -25)]);
    expect(await s.bookings.remindDue(t)).toBe(1);
    expect((await titles(emeka))[0]).toBe("Finished this job?");
    await put(b.id, "provider_done_at = $2", [from(t, -49)]);
    expect(await s.bookings.remindDue(t)).toBe(1);
    expect((await titles(ada))[0]).toBe("One day left to check the work");
    await put(b.id, "status = 'cancelled'");
    expect(await s.bookings.remindDue(t)).toBe(0);
  });
});

describe("complaint evidence", () => {
  it("marks chats by the same rules on the admin desk as on the server", () => {
    const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8").replaceAll("\r\n", "\n");
    expect(read("../../src/lib/contact.ts").split("\n").slice(1).join("\n")).toBe(read("../src/lib/contact.ts"));
  });
});
