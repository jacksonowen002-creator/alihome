import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { documentedRoutes } from "../src/docs.js";
import { startServer } from "./helpers.js";

let s: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => {
  s = await startServer();
});
afterAll(() => s.close());

describe("API docs (/docs)", () => {
  it("documents every route the API serves, and nothing that doesn't exist", () => {
    expect([...documentedRoutes()].sort()).toEqual([...new Set(s.routes)].sort());
  });

  it("serves the Swagger page with its own CSP and a valid OpenAPI document", async () => {
    const page = await fetch(`${s.base}/docs/static/index.html`);
    expect(page.status).toBe(200);
    expect(page.headers.get("content-security-policy")).toContain("script-src 'self'");
    expect(page.headers.get("content-security-policy")).not.toContain("upgrade-insecure-requests");
    const doc = await s.call("GET", "/docs/json");
    expect(doc.status).toBe(200);
    expect(doc.body.openapi).toBe("3.0.3");
    expect(doc.body.paths["/v1/bookings/{id}/quotation"].post.security).toEqual([{ bearer: [] }]);
    expect(doc.body.paths["/v1/catalog/listings"].get.security).toBeUndefined();
  });

  it("leaves JSON API responses with the strict CSP", async () => {
    const r = await fetch(`${s.base}/v1/catalog/categories`);
    expect(r.headers.get("content-security-policy")).toContain("default-src 'none'");
  });
});
