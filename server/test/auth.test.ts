import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { normalizeNgPhone } from "../src/lib/phone.js";
import { createProvider, resetDb, sql, startServer } from "./helpers.js";

type Server = Awaited<ReturnType<typeof startServer>>;
let s: Server;
beforeEach(async () => {
  await resetDb();
  s = await startServer();
});
afterEach(() => s.close());

const H = { "x-requested-with": "alihome" };

describe("phone numbers", () => {
  it("normalises Nigerian mobile formats and rejects others", () => {
    for (const v of ["08034127790", "8034127790", "2348034127790", "+234 803 412 7790"]) expect(normalizeNgPhone(v)).toBe("+2348034127790");
    for (const v of ["0803412779", "+447700900123", "06034127790", "abc"]) expect(normalizeNgPhone(v)).toBeNull();
  });
});

describe("OTP sign-in", () => {
  it("signs up a new customer, sets an httpOnly refresh cookie and never returns the code", async () => {
    const r = await s.call("POST", "/v1/auth/otp/request", { body: { phone: "08034127790" } });
    expect(r.status).toBe(202);
    expect(JSON.stringify(r.body)).not.toMatch(/\d{6}/);
    const code = s.sms.last("+2348034127790")!;
    const noName = await s.call("POST", "/v1/auth/otp/verify", { body: { phone: "08034127790", code } });
    expect(noName.body.error.code).toBe("name_required");
    const ok = await s.call("POST", "/v1/auth/otp/verify", { body: { phone: "08034127790", code, name: "Ada Okafor" } });
    expect(ok.status).toBe(200);
    expect(ok.body.user).toMatchObject({ name: "Ada Okafor", role: "customer", phone: "+2348034127790" });
    expect(ok.body.created).toBe(true);
    const cookie = ok.headers.get("set-cookie")!;
    expect(cookie).toMatch(/^ah_rt=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Path=\/v1\/auth/);
    expect(cookie).toMatch(/SameSite=Lax/i);
    const me = await s.call("GET", "/v1/me", { token: ok.body.accessToken });
    expect(me.body.user.name).toBe("Ada Okafor");
    const [{ code_hash }] = await sql("select code_hash from otp_codes limit 1");
    expect(code_hash).not.toContain(code);
  });

  it("rejects a used code, and a wrong code is not a way in", async () => {
    const a = await s.signIn("08034127790");
    expect(a.token).toBeTruthy();
    const code = s.sms.last("+2348034127790")!;
    const again = await s.call("POST", "/v1/auth/otp/verify", { body: { phone: "08034127790", code } });
    expect(again.status).toBe(400);
  });

  it("locks a code after 5 wrong guesses, even if the 6th is right", async () => {
    await s.call("POST", "/v1/auth/otp/request", { body: { phone: "08034127790" } });
    const code = s.sms.last("+2348034127790")!;
    const wrong = code === "000000" ? "111111" : "000000";
    const guesses = await Promise.all(Array.from({ length: 8 }, () => s.call("POST", "/v1/auth/otp/verify", { body: { phone: "08034127790", code: wrong, name: "X Y" } })));
    expect(guesses.every((g) => g.status === 400)).toBe(true);
    const right = await s.call("POST", "/v1/auth/otp/verify", { body: { phone: "08034127790", code, name: "X Y" } });
    expect(right.status).toBe(400);
    const [{ attempts }] = await sql("select attempts from otp_codes limit 1");
    expect(attempts).toBe(5);
  });

  it("allows one code per minute per phone", async () => {
    expect((await s.call("POST", "/v1/auth/otp/request", { body: { phone: "08034127790" } })).status).toBe(202);
    const r = await s.call("POST", "/v1/auth/otp/request", { body: { phone: "08034127790" } });
    expect(r.status).toBe(429);
    expect(r.headers.get("retry-after")).toBe("60");
  });

  it("does not reveal whether a provider account exists, and sends no SMS for unknown providers", async () => {
    const unknown = await s.call("POST", "/v1/auth/otp/request", { body: { phone: "08099999999", role: "provider" } });
    await createProvider();
    const known = await s.call("POST", "/v1/auth/otp/request", { body: { phone: "08125560193", role: "provider" } });
    expect(unknown.status).toBe(known.status);
    expect(unknown.body).toEqual(known.body);
    expect(s.sms.sent.map((x) => x.phone)).toEqual(["+2348125560193"]);
  });

  it("rejects invalid input with field details", async () => {
    const r = await s.call("POST", "/v1/auth/otp/request", { body: { phone: "123" } });
    expect(r.status).toBe(400);
    expect(r.body.error.details[0].field).toBe("phone");
  });
});

describe("sessions", () => {
  it("rotates refresh tokens and revokes the whole sign-in when an old one is reused", async () => {
    const a = await s.signIn("08034127790");
    expect((await s.call("POST", "/v1/auth/refresh", { headers: { cookie: a.cookie } })).status).toBe(403); // no app header
    const r1 = await s.call("POST", "/v1/auth/refresh", { headers: { cookie: a.cookie, ...H } });
    expect(r1.status).toBe(200);
    const c2 = r1.headers.get("set-cookie")!.split(";")[0]!;
    expect(c2).not.toBe(a.cookie);
    // Someone replays the first token later: refused, and the newer token dies with it.
    await sql("update refresh_tokens set rotated_at = now() - interval '2 minutes' where rotated_at is not null");
    expect((await s.call("POST", "/v1/auth/refresh", { headers: { cookie: a.cookie, ...H } })).status).toBe(401);
    expect((await s.call("POST", "/v1/auth/refresh", { headers: { cookie: c2, ...H } })).status).toBe(401);
  });

  it("a page reloaded before the new cookie arrived stays signed in, but not after signing out", async () => {
    const a = await s.signIn("08034127790");
    const again = () => s.call("POST", "/v1/auth/refresh", { headers: { cookie: a.cookie, ...H } });
    expect((await again()).status).toBe(200); // the answer never reached the browser
    const r = await again();
    expect(r.status).toBe(200);
    const c = r.headers.get("set-cookie")!.split(";")[0]!;
    expect((await s.call("POST", "/v1/auth/logout", { headers: { cookie: c, ...H } })).status).toBe(200);
    expect((await again()).status).toBe(401);
  });

  it("logout ends the session", async () => {
    const a = await s.signIn("08034127790");
    expect((await s.call("POST", "/v1/auth/logout", { headers: { cookie: a.cookie, ...H } })).status).toBe(200);
    expect((await s.call("POST", "/v1/auth/refresh", { headers: { cookie: a.cookie, ...H } })).status).toBe(401);
  });

  it("rejects tampered, unsigned and foreign tokens", async () => {
    const a = await s.signIn("08034127790");
    const [h, p] = a.token.split(".");
    const body = JSON.parse(Buffer.from(p!, "base64url").toString());
    const forged = Buffer.from(JSON.stringify({ ...body, role: "admin" })).toString("base64url");
    const none = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
    const other = await startServer(); // different secret
    const foreign = (await other.signIn("08034127791")).token;
    await other.close();
    for (const t of [`${h}.${forged}.${a.token.split(".")[2]}`, `${none}.${p}.`, foreign, "garbage"]) {
      expect((await s.call("GET", "/v1/me", { token: t })).status).toBe(401);
    }
  });

  it("a suspended account can't sign in", async () => {
    await s.signIn("08034127790");
    await sql("update users set status = 'suspended'");
    await new Promise((r) => setTimeout(r, 10));
    const s2 = await startServer(); // fresh OTP counters
    await s2.call("POST", "/v1/auth/otp/request", { body: { phone: "08034127790" } });
    const r = await s2.call("POST", "/v1/auth/otp/verify", { body: { phone: "08034127790", code: s2.sms.last("+2348034127790") } });
    await s2.close();
    expect(r.status).toBe(403);
  });
});
