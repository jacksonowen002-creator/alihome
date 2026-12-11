import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createProvider, resetDb, sql, startServer } from "./helpers.js";

type Server = Awaited<ReturnType<typeof startServer>>;
let s: Server;
beforeEach(async () => {
  await resetDb();
  s = await startServer();
});
afterEach(() => s.close());

const H = { "x-requested-with": "alihome" };

describe("email sign-in", () => {
  it("signs up a customer by email: no phone needed, email stored lower case and verified, code never returned", async () => {
    const r = await s.call("POST", "/v1/auth/otp/request", { body: { email: "  Ernest.Test@Example.COM " } });
    expect(r.status).toBe(202);
    expect(JSON.stringify(r.body)).not.toMatch(/\d{6}/);
    expect(s.sms.sent).toHaveLength(0);
    const code = s.mail.last("ernest.test@example.com")!;
    expect(code).toMatch(/^\d{6}$/);
    const noName = await s.call("POST", "/v1/auth/otp/verify", { body: { email: "ernest.test@example.com", code } });
    expect(noName.body.error.code).toBe("name_required");
    const ok = await s.call("POST", "/v1/auth/otp/verify", { body: { email: "Ernest.Test@example.com", code, name: "Ernest Eke" } });
    expect(ok.status).toBe(200);
    expect(ok.body.user).toMatchObject({ name: "Ernest Eke", role: "customer", email: "ernest.test@example.com", phone: null });
    const [row] = await sql("select phone, email_verified_at from users where id = $1", [ok.body.user.id]);
    expect(row.phone).toBeNull();
    expect(row.email_verified_at).not.toBeNull();

    // Signing in again with the same email reaches the same account (a fresh server: one code a minute per email).
    s.close();
    s = await startServer();
    const again = await s.signInEmail("ERNEST.test@example.com");
    expect(again.user.id).toBe(ok.body.user.id);
    expect((await sql("select count(*)::int as n from users"))[0].n).toBe(1);
  });

  it("an email typed at checkout (unverified) never signs anyone into that account", async () => {
    const ada = await s.signIn("08034127790", "customer", "Ada Okafor");
    await sql("update users set email = 'ada@example.com' where id = $1", [ada.user.id]);
    const other = await s.signInEmail("ada@example.com", "Someone Else");
    expect(other.user.id).not.toBe(ada.user.id);
    expect(other.user.name).toBe("Someone Else");
    // Ada's own account is untouched.
    const me = await s.call("GET", "/v1/me", { token: ada.token });
    expect(me.body.user).toMatchObject({ id: ada.user.id, name: "Ada Okafor", phone: "+2348034127790" });
  });

  it("sends nothing to an email with no provider account, and the answer looks the same", async () => {
    const r = await s.call("POST", "/v1/auth/otp/request", { body: { email: "nobody@example.com", role: "provider" } });
    expect(r.status).toBe(202);
    expect(s.mail.sent).toHaveLength(0);
    // A provider whose email is verified can sign in with it.
    const id = await createProvider();
    await sql("update users set email = 'emeka@example.com', email_verified_at = now() where id = $1", [id]);
    await s.call("POST", "/v1/auth/otp/request", { body: { email: "emeka@example.com", role: "provider" } });
    const code = s.mail.last("emeka@example.com")!;
    const ok = await s.call("POST", "/v1/auth/otp/verify", { body: { email: "emeka@example.com", role: "provider", code } });
    expect(ok.status).toBe(200);
    expect(ok.body.user).toMatchObject({ id, role: "provider" });
  });

  it("throttles codes per email and rejects a code sent for another email", async () => {
    await s.call("POST", "/v1/auth/otp/request", { body: { email: "a@example.com" } });
    expect((await s.call("POST", "/v1/auth/otp/request", { body: { email: "a@example.com" } })).status).toBe(429);
    await s.call("POST", "/v1/auth/otp/request", { body: { email: "b@example.com" } });
    const codeA = s.mail.last("a@example.com")!;
    const cross = await s.call("POST", "/v1/auth/otp/verify", { body: { email: "b@example.com", code: codeA, name: "X Y" } });
    // Wrong unless both random codes happen to match.
    if (codeA !== s.mail.last("b@example.com")) expect(cross.status).toBe(400);
  });

  it("needs exactly one of phone or email", async () => {
    expect((await s.call("POST", "/v1/auth/otp/request", { body: {} })).status).toBe(400);
    expect((await s.call("POST", "/v1/auth/otp/request", { body: { phone: "08034127790", email: "a@example.com" } })).status).toBe(400);
    expect((await s.call("POST", "/v1/auth/otp/request", { body: { email: "not-an-email" } })).status).toBe(400);
    expect(s.mail.sent).toHaveLength(0);
    expect(s.sms.sent).toHaveLength(0);
  });
});

describe("one session per app", () => {
  it("keeps the customer and provider sessions in separate cookies, each refreshing only its own role", async () => {
    await createProvider();
    const c = await s.signIn("08034127790", "customer", "Ada Okafor");
    const p = await s.signIn("08125560193", "provider");
    expect(c.cookie).toMatch(/^ah_rt=/);
    expect(p.cookie).toMatch(/^ah_rt_p=/);

    const both = `${c.cookie}; ${p.cookie}`;
    const rc = await s.call("POST", "/v1/auth/refresh", { headers: { cookie: both, ...H } });
    expect(rc.status).toBe(200);
    expect(rc.body.user.role).toBe("customer");
    const rp = await s.call("POST", "/v1/auth/refresh?role=provider", { headers: { cookie: both, ...H } });
    expect(rp.status).toBe(200);
    expect(rp.body.user.role).toBe("provider");

    // The provider's token presented as the customer cookie is refused, and does not end the provider's session.
    const pTok = rp.headers.get("set-cookie")!.split(";")[0]!.split("=")[1]!;
    const swapped = await s.call("POST", "/v1/auth/refresh", { headers: { cookie: `ah_rt=${pTok}`, ...H } });
    expect(swapped.status).toBe(401);
    const still = await s.call("POST", "/v1/auth/refresh?role=provider", { headers: { cookie: `ah_rt_p=${pTok}`, ...H } });
    expect(still.status).toBe(200);

    // Logging out of the provider app leaves the customer signed in.
    const cTok = rc.headers.get("set-cookie")!.split(";")[0]!;
    const pNow = still.headers.get("set-cookie")!.split(";")[0]!;
    expect((await s.call("POST", "/v1/auth/logout?role=provider", { headers: { cookie: `${cTok}; ${pNow}`, ...H } })).status).toBe(200);
    expect((await s.call("POST", "/v1/auth/refresh?role=provider", { headers: { cookie: pNow, ...H } })).status).toBe(401);
    expect((await s.call("POST", "/v1/auth/refresh", { headers: { cookie: cTok, ...H } })).status).toBe(200);
  });
});

describe("staging without SMS or email accounts", () => {
  it("says sign-in isn't switched on instead of sending nothing, while demo numbers keep working", async () => {
    s.close();
    s = await startServer({ APP_ENV: "staging", SMS_PROVIDER: "console", MAIL_PROVIDER: "console", DEMO_PHONES: "08034127790", DEMO_CODE: "482913" });
    const sms = await s.call("POST", "/v1/auth/otp/request", { body: { phone: "09031112233" } });
    expect(sms.status).toBe(503);
    expect(sms.body.error.code).toBe("sms_unavailable");
    const mail = await s.call("POST", "/v1/auth/otp/request", { body: { email: "a@example.com" } });
    expect(mail.body.error.code).toBe("email_unavailable");
    const demo = await s.call("POST", "/v1/auth/otp/request", { body: { phone: "08034127790" } });
    expect(demo.status).toBe(202);
  });
});

describe("sign-in limits behind a shared proxy", () => {
  it("counts session refreshes per session, so one busy visitor can't sign others out", async () => {
    const ada = await s.signInEmail("ada@example.com", "Ada Okafor");
    for (let i = 0; i < 30; i++) {
      const r = await s.call("POST", "/v1/auth/refresh", { headers: { cookie: "ah_rt=not-a-real-token", ...H } });
      expect(r.status).toBe(401);
    }
    const blocked = await s.call("POST", "/v1/auth/refresh", { headers: { cookie: "ah_rt=not-a-real-token", ...H } });
    expect(blocked.status).toBe(429);
    // Same address, different session: still fine.
    const ok = await s.call("POST", "/v1/auth/refresh", { headers: { cookie: ada.cookie, ...H } });
    expect(ok.status).toBe(200);
  });

  it("reads the visitor's address from CLIENT_IP_HEADER when set", async () => {
    s.close();
    s = await startServer({ CLIENT_IP_HEADER: "X-Forwarded-For" });
    const ask = (n: number, ip: string) =>
      s.call("POST", "/v1/auth/otp/request", { body: { email: `user${n}@example.com` }, headers: { "x-forwarded-for": `${ip}, 76.76.21.21` } });
    for (let i = 0; i < 20; i++) expect((await ask(i, "41.58.1.1")).status).toBe(202);
    expect((await ask(20, "41.58.1.1")).status).toBe(429);
    expect((await ask(21, "41.58.2.2")).status).toBe(202);
    // Junk in the header falls back to the connection address.
    const junk = await s.call("POST", "/v1/auth/otp/request", { body: { email: "junk@example.com" }, headers: { "x-forwarded-for": "not-an-ip" } });
    expect(junk.status).toBe(202);
  });
});

describe("code errors say what went wrong", () => {
  it("wrong code counts down, then locks; a new code works; an old code reads as expired", async () => {
    await s.call("POST", "/v1/auth/otp/request", { body: { email: "kemi@example.com" } });
    const good = s.mail.last("kemi@example.com")!;
    const bad = good === "000000" ? "111111" : "000000";
    const tryCode = (code: string) => s.call("POST", "/v1/auth/otp/verify", { body: { email: "kemi@example.com", code, name: "Kemi Ade" } });
    for (let left = 4; left >= 1; left--) {
      const r = await tryCode(bad);
      expect(r.body.error).toMatchObject({ code: "code_wrong", details: { triesLeft: left } });
    }
    expect((await tryCode(bad)).body.error.code).toBe("code_locked");
    // Locked: even the right code no longer works.
    expect((await tryCode(good)).body.error.code).toBe("code_locked");

    s.close();
    s = await startServer();
    await s.call("POST", "/v1/auth/otp/request", { body: { email: "kemi@example.com" } });
    const fresh = s.mail.last("kemi@example.com")!;
    expect((await tryCode(fresh)).status).toBe(200);
    // Used codes (and codes replaced by a newer one) read as expired.
    expect((await tryCode(fresh)).body.error.code).toBe("code_expired");
  });

  it("answers the same for a provider number with no account as for a real one", async () => {
    const id = await createProvider("+2348125560193");
    expect(id).toBeTruthy();
    const ask = (phone: string) => s.call("POST", "/v1/auth/otp/request", { body: { phone, role: "provider" } });
    const check = (phone: string) => s.call("POST", "/v1/auth/otp/verify", { body: { phone, role: "provider", code: "000000" } });
    expect((await ask("08125560193")).status).toBe(202);
    expect((await ask("09099990000")).status).toBe(202);
    const real = await check("08125560193");
    const none = await check("09099990000");
    // (A real code could be 000000; skip the comparison in that one-in-a-million case.)
    if (s.sms.last("+2348125560193") !== "000000") expect(none.body).toEqual(real.body);
    expect(none.body.error.code).toBe("code_wrong");
    expect(s.sms.last("+2349099990000")).toBeUndefined();
  });
});
