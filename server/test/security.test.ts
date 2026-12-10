import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";
import { CATEGORIES_KEY } from "../src/modules/catalog/routes.js";
import { ORIGIN, resetDb, sql, startServer } from "./helpers.js";

type Server = Awaited<ReturnType<typeof startServer>>;
let s: Server;
beforeEach(async () => {
  await resetDb();
  s = await startServer();
});
afterEach(() => s.close());

describe("HTTP hardening", () => {
  it("sends security headers and no framework fingerprint", async () => {
    const r = await fetch(s.base + "/health");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(r.headers.get("x-frame-options")).toBe("SAMEORIGIN");
    expect(r.headers.get("x-powered-by")).toBeNull();
  });

  it("allows only configured origins (CORS)", async () => {
    const pre = (origin: string) => fetch(s.base + "/v1/me", { method: "OPTIONS", headers: { origin, "access-control-request-method": "GET", "access-control-request-headers": "authorization" } });
    expect((await pre(ORIGIN)).headers.get("access-control-allow-origin")).toBe(ORIGIN);
    expect((await pre("https://evil.example")).headers.get("access-control-allow-origin")).toBeNull();
  });

  it("rejects oversized bodies and prototype pollution, and hides internals in errors", async () => {
    const big = await s.call("POST", "/v1/auth/otp/request", { body: { phone: "x".repeat(70_000) } });
    expect(big.status).toBe(413);
    const res = await fetch(s.base + "/v1/auth/otp/request", { method: "POST", headers: { "content-type": "application/json" }, body: '{"phone":"08034127790","__proto__":{"admin":true}}' });
    expect(res.status).toBe(400);
    const notFound = await s.call("GET", "/v1/nope");
    expect(notFound).toMatchObject({ status: 404, body: { error: { code: "not_found" } } });
    expect(JSON.stringify(notFound.body)).not.toMatch(/stack|node_modules/);
  });

  it("rate-limits sign-in endpoints per IP", async () => {
    const statuses = [];
    for (let i = 0; i < 22; i++) statuses.push((await s.call("POST", "/v1/auth/otp/request", { body: { phone: `0803000${String(i).padStart(4, "0")}` } })).status);
    expect(statuses.filter((x) => x === 429).length).toBe(2);
  });

  it("refuses to start in production without Redis or with the console SMS sender", () => {
    const base = { NODE_ENV: "production", DATABASE_URL: "postgres://x@y/z", JWT_SECRET: "a".repeat(64), HASH_PEPPER: "b".repeat(40) };
    expect(() => loadConfig(base)).toThrow(/REDIS_URL/);
    expect(() => loadConfig({ ...base, REDIS_URL: "redis://r:6379" })).toThrow(/SMS_PROVIDER=console/);
    expect(() => loadConfig({ ...base, JWT_SECRET: "short" })).toThrow(/JWT_SECRET/);
  });

  it("allows the log SMS sender and demo codes only on staging", () => {
    const base = { NODE_ENV: "production", DATABASE_URL: "postgres://x@y/z", JWT_SECRET: "a".repeat(64), HASH_PEPPER: "b".repeat(40), REDIS_URL: "redis://r:6379" };
    const demo = { DEMO_PHONES: "08034127790", DEMO_CODE: "482915" };
    expect(() => loadConfig({ ...base, ...demo, SMS_PROVIDER: "termii", TERMII_API_KEY: "k", TERMII_SENDER_ID: "Alihome" })).toThrow(/APP_ENV=staging/);
    expect(loadConfig({ ...base, ...demo, APP_ENV: "staging" }).demoPhones.has("+2348034127790")).toBe(true);
    expect(() => loadConfig({ ...base, APP_ENV: "staging", DEMO_PHONES: "08034127790", DEMO_CODE: "123456" })).toThrow(/too easy/);
    expect(() => loadConfig({ ...base, APP_ENV: "staging", DEMO_PHONES: "08034127790" })).toThrow(/DEMO_CODE is required/);
  });

  it("signs demo numbers in with the fixed code without sending an SMS", async () => {
    const demo = await startServer({ DEMO_PHONES: "08034127790", DEMO_CODE: "482915" });
    try {
      expect((await demo.call("POST", "/v1/auth/otp/request", { body: { phone: "08034127790", role: "customer" } })).status).toBe(202);
      expect(demo.sms.sent).toHaveLength(0);
      const ok = await demo.call("POST", "/v1/auth/otp/verify", { body: { phone: "08034127790", role: "customer", code: "482915", name: "Ada" } });
      expect(ok.status).toBe(200);
      // Other numbers still get a random code by SMS.
      await demo.call("POST", "/v1/auth/otp/request", { body: { phone: "08125560100", role: "customer" } });
      expect(demo.sms.last("+2348125560100")).toMatch(/^\d{6}$/);
      expect(demo.sms.last("+2348125560100")).not.toBe("482915");
    } finally {
      await demo.close();
    }
  });

  it("reports readiness", async () => {
    expect((await s.call("GET", "/ready")).body).toEqual({ ok: true });
  });
});

describe("caching", () => {
  it("serves categories from the cache and refreshes after invalidation", async () => {
    await sql("insert into categories (name, icon, live, sort) values ('Cleaning', 'sparkles', true, 0)");
    const a = await s.call("GET", "/v1/catalog/categories");
    expect(a.body.categories).toEqual([{ name: "Cleaning", icon: "sparkles", live: true }]);
    expect(a.headers.get("cache-control")).toContain("s-maxage=300");
    await sql("update categories set live = false");
    expect((await s.call("GET", "/v1/catalog/categories")).body.categories[0].live).toBe(true); // cached
    await s.deps.cache.invalidate(CATEGORIES_KEY);
    expect((await s.call("GET", "/v1/catalog/categories")).body.categories[0].live).toBe(false);
  });
});
