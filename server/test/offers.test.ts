import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createProvider, resetDb, sql, startServer } from "./helpers.js";

type Server = Awaited<ReturnType<typeof startServer>>;
let s: Server;
let ada: Awaited<ReturnType<Server["signIn"]>>;
let emeka: Awaited<ReturnType<Server["signIn"]>>;
let threadId: string;

const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

beforeEach(async () => {
  await resetDb();
  s = await startServer();
  await createProvider();
  ada = await s.signIn("08034127790", "customer", "Ada Okafor");
  emeka = await s.signIn("08125560193", "provider");
  await sql("insert into listings (slug, provider_id, title, category, live, status, reviewed_at) values ('deep-home-cleaning', $1, 'Deep home cleaning', 'Cleaning', true, 'live', now())", [emeka.user.id]);
  // Ada opens a chat with Emeka without requesting anything.
  threadId = (await s.call("POST", "/v1/threads", { token: ada.token, body: { providerId: emeka.user.id } })).body.id;
});
afterEach(() => s.close());

const offer = (body: Record<string, unknown> = {}, token = emeka.token) =>
  s.call("POST", "/v1/bookings/offer", { token, body: { threadId, amount: 30000, date: inDays(2), notes: "Kitchen and two bathrooms.", validHours: 48, ...body } });

describe("offers sent from a chat", () => {
  it("creates a quoted order with the card in the chat; accepting with an address makes it payable", async () => {
    const o = await offer();
    expect(o.status).toBe(201);
    const b = o.body.booking;
    expect(b).toMatchObject({ status: "quoted", title: "Deep home cleaning", customer: { name: "Ada Okafor" }, quotation: { amount: 30000, status: "pending" }, area: "", address: { short: "Address to confirm" } });
    const msgs = await s.call("GET", `/v1/threads/${threadId}/messages`, { token: ada.token });
    expect(msgs.body.messages[0]).toMatchObject({ kind: "quote", bookingId: b.id });
    const n = await s.call("GET", "/v1/notifications", { token: ada.token });
    expect(n.body.items?.[0] ?? n.body.notifications?.[0]).toMatchObject({ title: "Emeka sent you an offer" });

    // No address yet: accepting asks for one.
    const noAddr = await s.call("POST", `/v1/bookings/${b.id}/quotation/respond`, { token: ada.token, body: { accept: true } });
    expect(noAddr.status).toBe(400);
    expect(noAddr.body.error.code).toBe("address_required");
    const a = await s.call("POST", "/v1/me/addresses", { token: ada.token, body: { label: "Home", line: "14 Admiralty Way, Lekki", short: "Lekki Phase 1", area: "Lekki" } });
    const ok = await s.call("POST", `/v1/bookings/${b.id}/quotation/respond`, { token: ada.token, body: { accept: true, addressId: a.body.addresses[0].id } });
    expect(ok.status).toBe(200);
    expect(ok.body.booking).toMatchObject({ status: "awaiting_payment", area: "Lekki", address: { short: "Lekki Phase 1" }, quotation: { status: "accepted" } });
    // It is a normal order for both sides now.
    expect((await s.call("GET", "/v1/bookings?tab=active", { token: emeka.token })).body.items.map((x: { id: string }) => x.id)).toEqual([b.id]);
  });

  it("uses the customer's primary address when there is one", async () => {
    await s.call("POST", "/v1/me/addresses", { token: ada.token, body: { label: "Office", line: "2 Broad St, Lagos Island", short: "Lagos Island", area: "Lagos Island" } });
    await s.call("POST", "/v1/me/addresses", { token: ada.token, body: { label: "Home", line: "14 Admiralty Way, Lekki", short: "Lekki Phase 1", area: "Lekki", primary: true } });
    const b = (await offer()).body.booking;
    expect(b).toMatchObject({ area: "Lekki", address: { short: "Lekki Phase 1" } });
    const ok = await s.call("POST", `/v1/bookings/${b.id}/quotation/respond`, { token: ada.token, body: { accept: true } });
    expect(ok.body.booking.status).toBe("awaiting_payment");
  });

  it("only the provider in the conversation can offer, and only for their own live service", async () => {
    expect((await offer({}, ada.token)).status).toBe(403);
    await createProvider("+2348099990001", "Other Pro");
    const other = await s.signIn("08099990001", "provider");
    expect((await offer({}, other.token)).status).toBe(404);
    expect((await offer({ listingSlug: "someone-elses" })).status).toBe(400);
    expect((await offer({ amount: 10 })).status).toBe(400);
    expect((await offer({ date: inDays(-1) })).status).toBe(400);
    // Another customer can't answer it.
    const b = (await offer()).body.booking;
    const zee = await s.signIn("09031112233", "customer", "Zee");
    expect((await s.call("POST", `/v1/bookings/${b.id}/quotation/respond`, { token: zee.token, body: { accept: false } })).status).toBe(404);
    // Nor accept it with someone else's address.
    const za = await s.call("POST", "/v1/me/addresses", { token: zee.token, body: { label: "Home", line: "1 Allen Avenue, Ikeja", short: "Ikeja", area: "Ikeja" } });
    expect((await s.call("POST", `/v1/bookings/${b.id}/quotation/respond`, { token: ada.token, body: { accept: true, addressId: za.body.addresses[0].id } })).body.error.code).toBe("address_required");
  });
});
