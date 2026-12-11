import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createProvider, next, resetDb, silent, sql, startServer } from "./helpers.js";

type Server = Awaited<ReturnType<typeof startServer>>;
let s: Server;
let ada: Awaited<ReturnType<Server["signIn"]>>;
let emeka: Awaited<ReturnType<Server["signIn"]>>;
let bisi: Awaited<ReturnType<Server["signIn"]>>;
let threadId: string;

beforeEach(async () => {
  await resetDb();
  s = await startServer();
  await createProvider();
  ada = await s.signIn("08034127790", "customer", "Ada Okafor");
  emeka = await s.signIn("08125560193", "provider");
  bisi = await s.signIn("08053301904", "customer", "Bisi Lawal");
  threadId = (await s.call("POST", "/v1/threads", { token: ada.token, body: { providerId: emeka.user.id } })).body.id;
});
afterEach(() => s.close());

describe("conversations over HTTP", () => {
  it("one thread per customer and provider; only customers start them", async () => {
    const again = await s.call("POST", "/v1/threads", { token: ada.token, body: { providerId: emeka.user.id } });
    expect(again.status).toBe(200);
    expect(again.body.id).toBe(threadId);
    expect((await s.call("POST", "/v1/threads", { token: emeka.token, body: { providerId: emeka.user.id } })).status).toBe(403);
    expect((await s.call("POST", "/v1/threads", { token: ada.token, body: { providerId: bisi.user.id } })).status).toBe(404);
  });

  it("sends, lists history and counts unread", async () => {
    const m = await s.call("POST", `/v1/threads/${threadId}/messages`, { token: ada.token, body: { text: "  Hi Emeka, can you clean a sofa?  " } });
    expect(m.status).toBe(201);
    expect(m.body.message).toMatchObject({ from: "customer", kind: "text", text: "Hi Emeka, can you clean a sofa?" });
    await s.call("POST", `/v1/threads/${threadId}/messages`, { token: emeka.token, body: { text: "Yes, send me photos." } });
    const h = await s.call("GET", `/v1/threads/${threadId}/messages`, { token: emeka.token });
    expect(h.body.messages.map((x: { from: string }) => x.from)).toEqual(["customer", "provider"]);
    const list = await s.call("GET", "/v1/threads", { token: ada.token });
    expect(list.body.threads[0]).toMatchObject({ id: threadId, unread: 1, other: { name: "Emeka Nwosu" }, last: { text: "Yes, send me photos.", mine: false } });
    await s.call("POST", `/v1/threads/${threadId}/read`, { token: ada.token });
    expect((await s.call("GET", "/v1/threads", { token: ada.token })).body.threads[0].unread).toBe(0);
  });

  it("a stranger can't read or write the conversation, and can't tell it exists", async () => {
    await s.call("POST", `/v1/threads/${threadId}/messages`, { token: ada.token, body: { text: "private" } });
    const read = await s.call("GET", `/v1/threads/${threadId}/messages`, { token: bisi.token });
    const missing = await s.call("GET", `/v1/threads/00000000-0000-4000-8000-000000000000/messages`, { token: bisi.token });
    expect(read.status).toBe(404);
    expect(read.body).toEqual(missing.body);
    expect((await s.call("POST", `/v1/threads/${threadId}/messages`, { token: bisi.token, body: { text: "hi" } })).status).toBe(404);
    expect((await s.call("GET", "/v1/threads", { token: bisi.token })).body.threads).toEqual([]);
    expect((await s.call("GET", `/v1/threads/${threadId}/messages`)).status).toBe(401);
  });

  it("a retried send with the same clientId is stored once", async () => {
    const body = { text: "Pay in the app, right?", clientId: "c-1234567890" };
    const a = await s.call("POST", `/v1/threads/${threadId}/messages`, { token: ada.token, body });
    const b = await s.call("POST", `/v1/threads/${threadId}/messages`, { token: ada.token, body });
    expect(b.body.message.id).toBe(a.body.message.id);
    expect((await sql("select count(*)::int as n from messages"))[0].n).toBe(1);
  });

  it("flags phone numbers, emails and account numbers for the admin without blocking them", async () => {
    for (const text of ["Call me on 0803 412 7790", "email ada@gmail.com", "GTB 0123456789", "See you at 9am"]) {
      expect((await s.call("POST", `/v1/threads/${threadId}/messages`, { token: ada.token, body: { text } })).status).toBe(201);
    }
    const rows = await sql("select body, flagged from messages order by created_at");
    expect(rows.map((r) => r.flagged)).toEqual([true, true, true, false]);
  });

  it("rejects empty, oversized and server-only messages", async () => {
    expect((await s.call("POST", `/v1/threads/${threadId}/messages`, { token: ada.token, body: { text: "   " } })).status).toBe(400);
    expect((await s.call("POST", `/v1/threads/${threadId}/messages`, { token: ada.token, body: { text: "x".repeat(2001) } })).status).toBe(400);
    const r = await s.call("POST", `/v1/threads/${threadId}/messages`, { token: ada.token, body: { text: "hi", kind: "quote" } });
    expect(r.body.message.kind).toBe("text");
  });

  it("limits a user to 10 messages per 10 seconds", async () => {
    const codes = [];
    for (let i = 0; i < 12; i++) codes.push((await s.call("POST", `/v1/threads/${threadId}/messages`, { token: ada.token, body: { text: `m${i}` } })).status);
    expect(codes.slice(0, 10).every((c) => c === 201)).toBe(true);
    expect(codes.slice(10)).toEqual([429, 429]);
  });
});

describe("real time", () => {
  it("delivers messages, typing and read receipts to the right people only", async () => {
    const [a, e, b] = await Promise.all([s.socket(ada.token), s.socket(emeka.token), s.socket(bisi.token)]);
    try {
      // HTTP send reaches the provider's socket instantly.
      const got = next<{ text: string; from: string }>(e, "message:new");
      const stranger = silent(b, "message:new");
      await s.call("POST", `/v1/threads/${threadId}/messages`, { token: ada.token, body: { text: "Are you on your way?" } });
      expect(await got).toMatchObject({ text: "Are you on your way?", from: "customer" });
      expect(await stranger).toBe(true);

      // Socket send with acknowledgement reaches the customer.
      const toAda = next<{ text: string }>(a, "message:new");
      const ack = await e.emitWithAck("message:send", { threadId, text: "10 minutes away", clientId: "sock-000000001" });
      expect(ack.ok).toBe(true);
      expect((await toAda).text).toBe("10 minutes away");

      const typing = next<{ threadId: string; from: string }>(a, "typing");
      await e.emitWithAck("typing", { threadId });
      expect(await typing).toEqual({ threadId, from: "provider" });

      const read = next<{ by: string }>(e, "thread:read");
      await a.emitWithAck("thread:read", { threadId });
      expect((await read).by).toBe("customer");

      // A stranger's socket can't post into the thread.
      const denied = await b.emitWithAck("message:send", { threadId, text: "let me in" });
      expect(denied).toMatchObject({ ok: false, error: { code: "not_found" } });
      const bad = await a.emitWithAck("message:send", { threadId: "nope", text: "x" });
      expect(bad).toMatchObject({ ok: false, error: { code: "bad_request" } });
    } finally {
      for (const x of [a, e, b]) x.disconnect();
    }
  });

  it("refuses sockets without a valid token", async () => {
    await expect(s.socket()).rejects.toThrow("unauthorized");
    await expect(s.socket("not-a-jwt")).rejects.toThrow("unauthorized");
  });

  it("disconnects a socket that floods events", async () => {
    const a = await s.socket(ada.token);
    const gone = next(a, "disconnect", 5000);
    for (let i = 0; i < 40; i++) a.emit("typing", { threadId });
    await gone;
    expect(a.connected).toBe(false);
  });

  it("disconnects when the access token expires", async () => {
    const short = await startServer({ ACCESS_TOKEN_TTL_SECONDS: "2" });
    try {
      await createProvider("+2348125560194", "Other Provider").catch(() => undefined);
      const t = await short.signIn("08034127799", "customer", "Short Lived");
      const sock = await short.socket(t.token);
      const expired = next(sock, "auth:expired", 5000);
      await expired;
      await new Promise((r) => setTimeout(r, 100));
      expect(sock.connected).toBe(false);
    } finally {
      await short.close();
    }
  });
});

describe("realtime through the site's proxy", () => {
  it("connects by long-polling on /realtime without a trailing slash", async () => {
    const { io } = await import("socket.io-client");
    const a = await s.signIn("09031112233", "customer", "Proxy Test");
    const sock = io(s.base, { path: "/realtime", addTrailingSlash: false, transports: ["polling"], auth: { token: a.token }, reconnection: false, extraHeaders: { origin: "http://127.0.0.1:4317" } });
    await new Promise<void>((resolve, reject) => {
      sock.once("connect", () => resolve());
      sock.once("connect_error", reject);
    });
    expect(sock.io.engine.transport.name).toBe("polling");
    sock.close();
  });
});
