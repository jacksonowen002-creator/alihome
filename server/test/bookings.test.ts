import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createProvider, next, resetDb, sql, startServer } from "./helpers.js";

type Server = Awaited<ReturnType<typeof startServer>>;
let s: Server;
let ada: Awaited<ReturnType<Server["signIn"]>>;
let emeka: Awaited<ReturnType<Server["signIn"]>>;
let addressId: string;

const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

async function listing(providerId: string, slug = "deep-home-cleaning", live = true) {
  await sql("insert into listings (slug, provider_id, title, category, live, status) values ($1, $2, 'Deep home cleaning', 'Cleaning', $3, case when $3 then 'live' else 'paused' end::listing_status)", [slug, providerId, live]);
}

beforeEach(async () => {
  await resetDb();
  s = await startServer();
  await createProvider();
  ada = await s.signIn("08034127790", "customer", "Ada Okafor");
  emeka = await s.signIn("08125560193", "provider");
  await listing(emeka.user.id);
  const a = await s.call("POST", "/v1/me/addresses", { token: ada.token, body: { label: "Home", line: "14 Admiralty Way, Lekki", short: "Lekki Phase 1", area: "Lekki" } });
  addressId = a.body.addresses[0].id;
});
afterEach(() => s.close());

const request = (token = ada.token, body: Record<string, unknown> = {}) =>
  s.call("POST", "/v1/bookings", { token, body: { listingSlug: "deep-home-cleaning", description: "3-bedroom flat, kitchen needs degreasing.", addressId, date: inDays(3), ...body } });
const quote = (id: string, body: Record<string, unknown> = {}, token = emeka.token) =>
  s.call("POST", `/v1/bookings/${id}/quotation`, { token, body: { amount: 45000, date: inDays(4), notes: "Two cleaners, about 5 hours.", validHours: 48, ...body } });
const respond = (id: string, accept: boolean, token = ada.token) => s.call("POST", `/v1/bookings/${id}/quotation/respond`, { token, body: { accept } });

describe("request → quotation → accept", () => {
  it("runs the whole flow, with the conversation and live updates", async () => {
    const proSock = await s.socket(emeka.token);
    const custSock = await s.socket(ada.token);

    const gotRequest = next<{ status: string }>(proSock, "booking:updated");
    const r = await request();
    expect(r.status).toBe(201);
    const b = r.body.booking;
    expect(b).toMatchObject({ status: "requested", title: "Deep home cleaning", listingSlug: "deep-home-cleaning", area: "Lekki", address: { short: "Lekki Phase 1" }, customer: { name: "Ada Okafor" } });
    expect(b.ref).toMatch(/^AH-BK-\d+$/);
    expect(b.customer).not.toHaveProperty("phone");
    expect((await gotRequest).status).toBe("requested");

    // The provider sees it in their jobs, and the request is the first message in the conversation.
    const jobs = await s.call("GET", "/v1/bookings?tab=active", { token: emeka.token });
    expect(jobs.body.items.map((x: { id: string }) => x.id)).toEqual([b.id]);
    const threads = await s.call("GET", "/v1/threads", { token: emeka.token });
    expect(threads.body.threads[0]).toMatchObject({ bookingId: b.id, last: { text: "Hi Emeka, 3-bedroom flat, kitchen needs degreasing." } });

    const gotQuote = next<{ kind: string; bookingId: string }>(custSock, "message:new");
    const q = await quote(b.id);
    expect(q.status).toBe(200);
    expect(q.body.booking).toMatchObject({ status: "quoted", quotation: { amount: 45000, validHours: 48, status: "pending", notes: "Two cleaners, about 5 hours." } });
    expect(q.body.booking.quotation.ref).toMatch(/^AH-QT-\d+$/);
    expect(await gotQuote).toMatchObject({ kind: "quote", bookingId: b.id });

    const a = await respond(b.id, true);
    expect(a.status).toBe(200);
    expect(a.body.booking).toMatchObject({ status: "awaiting_payment", quotation: { status: "accepted" }, date: q.body.booking.quotation.date });
    expect(a.body.booking.events.map((e: { type: string }) => e.type)).toEqual(["requested", "quoted", "accepted"]);

    proSock.close();
    custSock.close();
  });

  it("lets the customer decline a quotation and the provider decline a request", async () => {
    const one = (await request()).body.booking;
    await quote(one.id);
    expect((await respond(one.id, false)).body.booking).toMatchObject({ status: "declined", quotation: { status: "declined" } });

    const two = (await request()).body.booking;
    const d = await s.call("POST", `/v1/bookings/${two.id}/decline`, { token: emeka.token, body: { reason: "Fully booked that week" } });
    expect(d.body.booking).toMatchObject({ status: "declined", events: [{ type: "requested" }, { type: "declined", note: "Fully booked that week" }] });
    expect((await s.call("GET", "/v1/bookings?tab=cancelled", { token: ada.token })).body.items).toHaveLength(2);
  });
});

describe("rules the server enforces", () => {
  it("rejects moves the state machine doesn't allow (409)", async () => {
    const b = (await request()).body.booking;
    expect((await respond(b.id, true)).status).toBe(409); // nothing quoted yet
    await quote(b.id);
    expect((await quote(b.id)).status).toBe(200); // a quotation can be updated until it's answered
    expect((await s.call("POST", `/v1/bookings/${b.id}/decline`, { token: emeka.token, body: {} })).status).toBe(409);
    await respond(b.id, true);
    expect((await respond(b.id, true)).status).toBe(409); // accepted twice
    expect((await quote(b.id)).status).toBe(409); // and the price is final once accepted
    expect((await s.call("POST", `/v1/bookings/${b.id}/cancel`, { token: ada.token, body: { reason: "Changed my plans" } })).body.booking.status).toBe("cancelled");
    expect((await s.call("POST", `/v1/bookings/${b.id}/cancel`, { token: ada.token, body: { reason: "Again" } })).status).toBe(409);
  });

  it("only the right side can act, and strangers can't tell a booking exists", async () => {
    const b = (await request()).body.booking;
    expect((await quote(b.id, {}, ada.token)).status).toBe(403); // customers don't quote
    expect((await respond(b.id, true, emeka.token)).status).toBe(403);

    const eve = await s.signIn("08055550000", "customer", "Eve");
    expect((await s.call("GET", `/v1/bookings/${b.id}`, { token: eve.token })).status).toBe(404);
    expect((await s.call("POST", `/v1/bookings/${b.id}/cancel`, { token: eve.token, body: { reason: "Not mine" } })).status).toBe(404);
    await createProvider("+2348099990000", "Other Provider");
    const other = await s.signIn("08099990000", "provider");
    expect((await quote(b.id, {}, other.token)).status).toBe(404);
    expect((await s.call("GET", "/v1/bookings", { token: eve.token })).body.items).toEqual([]);
  });

  it("validates the amount and ignores anything the client tries to set", async () => {
    const b = (await request()).body.booking;
    expect((await quote(b.id, { amount: 999 })).status).toBe(400);
    expect((await quote(b.id, { amount: 1500.5 })).status).toBe(400);
    expect((await quote(b.id, { validHours: 1000 })).status).toBe(400);
    expect((await quote(b.id, { date: inDays(-1) })).status).toBe(400);
    const ok = await quote(b.id, { status: "completed", ref: "FAKE", sentAt: "2020-01-01T00:00:00Z" });
    expect(ok.body.booking.status).toBe("quoted");
    expect(ok.body.booking.quotation.ref).not.toBe("FAKE");
  });

  it("refuses an expired quotation (410)", async () => {
    const b = (await request()).body.booking;
    await quote(b.id, { validHours: 24 });
    await sql(`update bookings set quotation = jsonb_set(quotation, '{sentAt}', to_jsonb((now() - interval '25 hours')::text)) where id = $1`, [b.id]);
    const r = await respond(b.id, true);
    expect(r).toMatchObject({ status: 410, body: { error: { code: "expired" } } });
  });

  it("accepts a quotation once when two requests race", async () => {
    const b = (await request()).body.booking;
    await quote(b.id);
    const results = await Promise.all([respond(b.id, true), respond(b.id, true), respond(b.id, false)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    const events = await sql("select type from booking_events where booking_id = $1 and type in ('accepted', 'declined')", [b.id]);
    expect(events).toHaveLength(1);
  });

  it("checks the listing, the address, the customer and the photos", async () => {
    expect((await request(ada.token, { listingSlug: "no-such-service" })).status).toBe(404);
    await listing(emeka.user.id, "draft-service", false);
    expect((await request(ada.token, { listingSlug: "draft-service" })).status).toBe(404);

    const eve = await s.signIn("08055550000", "customer", "Eve");
    expect((await request(eve.token)).status).toBe(400); // Ada's address isn't Eve's

    expect((await request(ada.token, { photos: ["https://evil.example/x.jpg"] })).status).toBe(400);
    expect((await request(ada.token, { photos: ["data:image/png;base64,AAAA"] })).status).toBe(400);

    await sql("update users set status = 'blocked' where id = $1", [ada.user.id]);
    expect((await request()).status).toBe(403);
  });

  it("accepts photos from Alihome storage and posts them in the conversation", async () => {
    await s.close();
    s = await startServer({ UPLOAD_PUBLIC_BASE: "https://files.alihome.ng" });
    const token = (await s.signIn("08034127790", "customer")).token;
    const r = await request(token, { photos: ["https://files.alihome.ng/u/1.jpg", "https://files.alihome.ng/u/2.jpg", "https://files.alihome.ng/u/3.jpg"] });
    expect(r.status).toBe(201);
    expect((await request(token, { photos: ["https://files.alihome.ng.evil.example/x.jpg"] })).status).toBe(400);
    const t = (await s.call("GET", "/v1/threads", { token })).body.threads[0];
    const msgs = (await s.call("GET", `/v1/threads/${t.id}/messages`, { token })).body.messages;
    expect(msgs.map((m: { kind: string }) => m.kind)).toEqual(["text", "image", "image"]);
  });

  it("limits how many requests a customer can send in an hour", async () => {
    const statuses = [];
    for (let i = 0; i < 11; i++) statuses.push((await request()).status);
    expect(statuses.filter((x) => x === 429)).toHaveLength(1);
  });
});

describe("addresses and listings", () => {
  it("keeps exactly one primary address", async () => {
    const add = (body: Record<string, unknown>) => s.call("POST", "/v1/me/addresses", { token: ada.token, body: { label: "Office", line: "Plot 5, Adeola Odeku, VI", short: "Victoria Island", area: "Victoria Island", icon: "building", ...body } });
    let list = (await add({ primary: true })).body.addresses;
    expect(list.map((a: { label: string; primary: boolean }) => [a.label, a.primary])).toEqual([["Office", true], ["Home", false]]);
    list = (await s.call("DELETE", `/v1/me/addresses/${list[0].id}`, { token: ada.token })).body.addresses;
    expect(list).toMatchObject([{ label: "Home", primary: true }]);

    const eve = await s.signIn("08055550000", "customer", "Eve");
    expect((await s.call("DELETE", `/v1/me/addresses/${addressId}`, { token: eve.token })).status).toBe(404);
    expect((await s.call("POST", "/v1/me/addresses", { token: eve.token, body: { id: addressId, label: "Mine now", line: "Somewhere in Lagos", short: "Lagos", area: "Lekki" } })).status).toBe(404);
  });

  it("lists only live services, always fresh for the browser", async () => {
    await listing(emeka.user.id, "draft-service", false);
    const r = await s.call("GET", "/v1/catalog/listings");
    expect(r.body.listings.map((l: { slug: string }) => l.slug)).toEqual(["deep-home-cleaning"]);
    expect(r.body.listings[0].provider).toEqual({ id: emeka.user.id, name: "Emeka Nwosu", avatarUrl: null });
    expect(r.headers.get("cache-control")).toBe("no-cache");
    expect((await s.call("GET", "/v1/catalog/listings/draft-service")).status).toBe(404);
  });
});
