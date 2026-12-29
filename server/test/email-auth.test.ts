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

  it("says the email couldn't be sent when the mail server is down", async () => {
    s.mail.sendOtp = async () => {
      throw Object.assign(new Error("Timeout"), { code: "ETIMEDOUT" });
    };
    const r = await s.call("POST", "/v1/auth/otp/request", { body: { email: "ada@example.com" } });
    expect(r.status).toBe(503);
    expect(r.body.error).toMatchObject({ code: "email_unavailable", message: expect.stringContaining("try again in a minute") });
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

describe("launched with email codes only (no SMS account)", () => {
  it("tells a phone number to use email, sends nothing, and email sign-in works as usual", async () => {
    s.close();
    s = await startServer({ SMS_PROVIDER: "off" });
    const sms = await s.call("POST", "/v1/auth/otp/request", { body: { phone: "09031112233" } });
    expect(sms.status).toBe(503);
    expect(sms.body.error).toMatchObject({ code: "sms_unavailable", message: "Codes by SMS aren't switched on yet. Please use your email." });
    expect((await sql("select count(*)::int as n from otp_codes"))[0].n).toBe(0);
    // The same for a provider's phone: nothing about the account is told, and no code is stored.
    await createProvider();
    expect((await s.call("POST", "/v1/auth/otp/request", { body: { phone: "08125560193", role: "provider" } })).status).toBe(503);
    const ok = await s.signInEmail("ada@example.com", "Ada Okafor");
    expect(ok.user).toMatchObject({ role: "customer", email: "ada@example.com" });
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

describe("the main log in opens the right account", () => {
  const EMAIL = "cleaner@example.com";
  /** Asks for a code the way the site's main log in does (role customer) and returns it. */
  const codeFor = async (email = EMAIL) => {
    expect((await s.call("POST", "/v1/auth/otp/request", { body: { email } })).status).toBe(202);
    return s.mail.last(email)!;
  };
  const verify = (code: string, extra: Record<string, unknown> = {}, email = EMAIL) => s.call("POST", "/v1/auth/otp/verify", { body: { email, code, ...extra } });
  const provider = async (email = EMAIL) => {
    const id = await createProvider();
    await sql("update users set email = $2, email_verified_at = now() where id = $1", [id, email]);
    return id;
  };
  const customers = async (email = EMAIL) => (await sql("select id from users where email = $1 and role = 'customer'", [email])).length;

  it("a provider's email opens the provider account, with the provider cookie, and makes no customer account", async () => {
    const id = await provider();
    const r = await verify(await codeFor(), { account: "any" });
    expect(r.status).toBe(200);
    expect(r.body.user).toMatchObject({ id, role: "provider" });
    expect(r.headers.get("set-cookie")).toMatch(/^ah_rt_p=/);
    expect(await customers()).toBe(0);
    // The session is a provider's: it reaches provider data and refreshes with the provider cookie only.
    expect((await s.call("GET", "/v1/provider/listings", { token: r.body.accessToken })).status).toBe(200);
    const cookie = r.headers.get("set-cookie")!.split(";")[0]!;
    expect((await s.call("POST", "/v1/auth/refresh?role=provider", { headers: { ...H, cookie } })).status).toBe(200);
    expect((await s.call("POST", "/v1/auth/refresh?role=customer", { headers: { ...H, cookie: cookie.replace("ah_rt_p=", "ah_rt=") } })).status).toBe(401);
  });

  it("without the option nothing changes: the same email is asked for a name and gets a customer account", async () => {
    await provider();
    const code = await codeFor();
    expect((await verify(code)).body.error.code).toBe("name_required");
    const r = await verify(code, { name: "Cleaner As Customer" });
    expect(r.body.user.role).toBe("customer");
    expect(r.headers.get("set-cookie")).toMatch(/^ah_rt=/);
  });

  it("with both accounts it asks which one, keeps the code for the answer, and opens the one chosen", async () => {
    const id = await provider();
    const first = await verify(await codeFor(), { account: "customer", name: "Cleaner As Customer" });
    expect(first.body.user.role).toBe("customer");

    s.close();
    s = await startServer();
    let code = await codeFor();
    const ask = await verify(code, { account: "any" });
    expect(ask.status).toBe(409);
    expect(ask.body.error.code).toBe("choose_account");
    expect(ask.headers.get("set-cookie")).toBeNull();
    const asProvider = await verify(code, { account: "provider" });
    expect(asProvider.body.user).toMatchObject({ id, role: "provider" });
    // The code is used up now.
    expect((await verify(code, { account: "customer" })).body.error.code).toBe("code_expired");

    s.close();
    s = await startServer();
    code = await codeFor();
    expect((await verify(code, { account: "any" })).body.error.code).toBe("choose_account");
    const asCustomer = await verify(code, { account: "customer" });
    expect(asCustomer.body.user).toMatchObject({ id: first.body.user.id, role: "customer" });
    expect(asCustomer.headers.get("set-cookie")).toMatch(/^ah_rt=/);
    expect(await customers()).toBe(1);
  });

  it("someone with no provider account is a customer as before, and can't ask for a provider account", async () => {
    const code = await codeFor("ada@example.com");
    expect((await verify(code, { account: "provider" }, "ada@example.com")).status).toBe(409);
    expect((await verify(code, { account: "any" }, "ada@example.com")).body.error.code).toBe("name_required");
    const r = await verify(code, { account: "any", name: "Ada Okafor" }, "ada@example.com");
    expect(r.body.user).toMatchObject({ role: "customer", name: "Ada Okafor" });
    expect(await sql("select id from users where email = 'ada@example.com' and role = 'provider'")).toHaveLength(0);
  });

  it("tells nothing about a provider account without the right code", async () => {
    await provider();
    const code = await codeFor();
    const wrong = code === "000000" ? "111111" : "000000";
    const a = await verify(wrong, { account: "any" });
    await codeFor("ada@example.com");
    const b = await verify(wrong, { account: "any" }, "ada@example.com");
    expect(a.status).toBe(400);
    expect(a.body).toEqual(b.body);
    expect(a.body.error.code).toBe("code_wrong");
  });

  it("a suspended provider account is not opened, and is not offered next to a customer account", async () => {
    const id = await provider();
    await sql("update users set status = 'suspended' where id = $1", [id]);
    const alone = await verify(await codeFor(), { account: "any" });
    expect(alone.status).toBe(403);
    expect(alone.body.error.code).toBe("suspended");
    expect(await customers()).toBe(0);

    await sql("insert into users (role, email, email_verified_at, name) values ('customer', $1, now(), 'Cleaner As Customer')", [EMAIL]);
    s.close();
    s = await startServer();
    const code = await codeFor();
    expect((await verify(code, { account: "provider" })).status).toBe(403);
    s.close();
    s = await startServer();
    const r = await verify(await codeFor(), { account: "any" });
    expect(r.body.user.role).toBe("customer");
  });

  it("works by phone too, and the option never reaches an admin account", async () => {
    await createProvider();
    await s.call("POST", "/v1/auth/otp/request", { body: { phone: "08125560193" } });
    const r = await s.call("POST", "/v1/auth/otp/verify", { body: { phone: "08125560193", code: s.sms.last("+2348125560193"), account: "any" } });
    expect(r.body.user.role).toBe("provider");

    await sql("insert into users (role, email, email_verified_at, name) values ('admin', 'boss@example.com', now(), 'Boss')");
    const code = await codeFor("boss@example.com");
    expect((await verify(code, { account: "provider" }, "boss@example.com")).status).toBe(409);
    expect((await verify(code, { account: "any" }, "boss@example.com")).body.error.code).toBe("name_required");
    // A provider-role or admin-role sign-in ignores the option.
    await s.call("POST", "/v1/auth/otp/request", { body: { email: "boss@example.com", role: "admin" } });
    const admin = await s.call("POST", "/v1/auth/otp/verify", { body: { email: "boss@example.com", role: "admin", code: s.mail.last("boss@example.com"), account: "provider" } });
    expect(admin.body.user.role).toBe("admin");
    expect(admin.headers.get("set-cookie")).toMatch(/^ah_rt_a=/);
  });
});

describe("switching between a person's customer and provider accounts", () => {
  const EMAIL = "cleaner@example.com";
  const PHONE = "+2348125560193";
  /** The cookie the answer sets (not the one it clears). */
  const cookieOf = (r: { headers: Headers }, name: string) => r.headers.getSetCookie().map((c) => c.split(";")[0]!).find((c) => c.startsWith(`${name}=`) && c.length > name.length + 1) ?? null;
  const cleared = (r: { headers: Headers }, name: string) => r.headers.getSetCookie().some((c) => c.startsWith(`${name}=;`));
  const byEmail = async (extra: Record<string, unknown>, email = EMAIL) => {
    expect((await s.call("POST", "/v1/auth/otp/request", { body: { email } })).status).toBe(202);
    return s.call("POST", "/v1/auth/otp/verify", { body: { email, code: s.mail.last(email)!, ...extra } });
  };
  const byPhone = async (extra: Record<string, unknown>, phone = "08125560193") => {
    expect((await s.call("POST", "/v1/auth/otp/request", { body: { phone } })).status).toBe(202);
    return s.call("POST", "/v1/auth/otp/verify", { body: { phone, code: s.sms.last(`+234${phone.slice(1)}`), ...extra } });
  };
  const switchFrom = (role: "customer" | "provider" | "admin", cookie: string, headers: Record<string, string> = H) => s.call("POST", `/v1/auth/switch?role=${role}`, { headers: { ...headers, cookie } });
  const count = async (role: string) => (await sql("select count(*)::int as n from users where role = $1", [role]))[0].n as number;

  it("a customer with a provider account on the same email moves to it and back without a new code", async () => {
    const id = await createProvider();
    await sql("update users set email = $2, email_verified_at = now() where id = $1", [id, EMAIL]);
    const c = await byEmail({ account: "customer", name: "Cleaner As Customer" });
    expect(c.body.user.role).toBe("customer");
    expect(c.body.canSwitch).toBe(true);
    const cCookie = cookieOf(c, "ah_rt")!;
    const codes = s.mail.sent.length;

    const p = await switchFrom("customer", cCookie);
    expect(p.status).toBe(200);
    expect(p.body.user).toMatchObject({ id, role: "provider" });
    expect(p.body.canSwitch).toBe(true);
    expect(cleared(p, "ah_rt")).toBe(true);
    const pCookie = cookieOf(p, "ah_rt_p")!;
    expect(pCookie).toBeTruthy();
    // The provider session is real, and the customer one it came from is over.
    expect((await s.call("GET", "/v1/provider/listings", { token: p.body.accessToken })).status).toBe(200);
    expect((await s.call("POST", "/v1/auth/refresh", { headers: { ...H, cookie: cCookie } })).status).toBe(401);

    // After a refresh the new session still knows how the person logged in.
    const r = await s.call("POST", "/v1/auth/refresh?role=provider", { headers: { ...H, cookie: pCookie } });
    expect(r.body.canSwitch).toBe(true);
    const back = await switchFrom("provider", cookieOf(r, "ah_rt_p")!);
    expect(back.body.user).toMatchObject({ id: c.body.user.id, role: "customer" });
    expect(cleared(back, "ah_rt_p")).toBe(true);
    expect(cookieOf(back, "ah_rt")).toBeTruthy();
    expect(await count("customer")).toBe(1);
    expect(await count("provider")).toBe(1);
    expect(s.mail.sent.length).toBe(codes);
  });

  it("a customer with no provider account is told so and stays signed in", async () => {
    const c = await byEmail({ account: "any", name: "Ada Okafor" }, "ada@example.com");
    expect(c.body.canSwitch).toBe(false);
    const cookie = cookieOf(c, "ah_rt")!;
    const r = await switchFrom("customer", cookie);
    expect(r.status).toBe(404);
    expect(r.body.error.code).toBe("no_provider_account");
    expect(r.headers.getSetCookie()).toHaveLength(0);
    expect((await s.call("POST", "/v1/auth/refresh", { headers: { ...H, cookie } })).status).toBe(200);
    expect(await count("provider")).toBe(0);
  });

  it("a provider without a customer account gets one with their name and the phone they logged in with", async () => {
    const id = await createProvider();
    const p = await byPhone({ account: "any" });
    expect(p.body.user).toMatchObject({ id, role: "provider" });
    expect(p.body.canSwitch).toBe(true);
    const c = await switchFrom("provider", cookieOf(p, "ah_rt_p")!);
    expect(c.status).toBe(200);
    expect(c.body.user).toMatchObject({ role: "customer", name: "Emeka Nwosu", phone: PHONE });
    expect(await count("customer")).toBe(1);
    // And it is the account the same phone opens at the log in.
    s.close();
    s = await startServer();
    const again = await byPhone({ account: "customer" });
    expect(again.body.user.id).toBe(c.body.user.id);
  });

  it("only reaches an account on the phone or email the code was sent to, never one that merely shares another detail", async () => {
    // A provider whose row carries someone else's email (typed on the application, never proved by them).
    const id = await createProvider();
    await sql("update users set email = 'victim@example.com', email_verified_at = now() where id = $1", [id]);
    const victim = await byEmail({ account: "customer", name: "The Victim" }, "victim@example.com");
    const p = await byPhone({ account: "any" });
    expect(p.body.user.id).toBe(id);
    const c = await switchFrom("provider", cookieOf(p, "ah_rt_p")!);
    expect(c.status).toBe(200);
    expect(c.body.user.id).not.toBe(victim.body.user.id);
    expect(c.body.user).toMatchObject({ role: "customer", phone: PHONE, email: null });

    // The other way round: a customer whose row has an unproved email can't reach the provider account that uses it.
    s.close();
    s = await startServer();
    await resetDb();
    const other = await createProvider("+2348090000001", "Someone Else");
    await sql("update users set email = 'pro@example.com', email_verified_at = now() where id = $1", [other]);
    const ada = await byPhone({ name: "Ada Okafor" }, "08034127790");
    await sql("update users set email = 'pro@example.com' where id = $1", [ada.body.user.id]);
    const r = await switchFrom("customer", cookieOf(ada, "ah_rt")!);
    expect(r.status).toBe(404);
  });

  it("does not open a suspended account, and leaves the current session alone", async () => {
    const id = await createProvider();
    await sql("update users set email = $2, email_verified_at = now() where id = $1", [id, EMAIL]);
    const c = await byEmail({ account: "customer", name: "Cleaner As Customer" });
    await sql("update users set status = 'suspended' where id = $1", [id]);
    const cookie = cookieOf(c, "ah_rt")!;
    const r = await switchFrom("customer", cookie);
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe("suspended");
    const still = await s.call("POST", "/v1/auth/refresh", { headers: { ...H, cookie } });
    expect(still.status).toBe(200);
    expect(still.body.canSwitch).toBe(false);
  });

  it("asks for a new log in when it can't tell how the person logged in, and refuses everyone else", async () => {
    const id = await createProvider();
    await sql("update users set email = $2, email_verified_at = now() where id = $1", [id, EMAIL]);
    const c = await byEmail({ account: "customer", name: "Cleaner As Customer" });
    const cookie = cookieOf(c, "ah_rt")!;
    // No app header (a form on another site), no cookie, the wrong role's cookie name.
    expect((await switchFrom("customer", cookie, {})).status).toBe(403);
    expect((await s.call("POST", "/v1/auth/switch", { headers: H })).status).toBe(400);
    expect((await switchFrom("provider", cookie.replace("ah_rt=", "ah_rt_p="))).status).toBe(401);
    // A session from before the log in detail was recorded.
    await sql("update refresh_tokens set proved = null");
    const old = await switchFrom("customer", cookie);
    expect(old.status).toBe(409);
    expect(old.body.error.code).toBe("login_again");
    // The email on the account changed after logging in: the proof is about another address.
    await sql("update refresh_tokens set proved = 'email:before@example.com'");
    expect((await switchFrom("customer", cookie)).body.error.code).toBe("login_again");
    expect((await s.call("POST", "/v1/auth/refresh", { headers: { ...H, cookie } })).body.canSwitch).toBe(false);
  });

  it("is not for the admin desk", async () => {
    await sql("insert into users (role, email, email_verified_at, name) values ('admin', 'boss@example.com', now(), 'Boss'), ('provider', 'boss@example.com', now(), 'Boss Pro')");
    await s.call("POST", "/v1/auth/otp/request", { body: { email: "boss@example.com", role: "admin" } });
    const a = await s.call("POST", "/v1/auth/otp/verify", { body: { email: "boss@example.com", role: "admin", code: s.mail.last("boss@example.com")! } });
    expect(a.status).toBe(200);
    expect(a.body.canSwitch).toBe(false);
    expect((await switchFrom("admin", cookieOf(a, "ah_rt_a")!)).status).toBe(401);
  });
});
