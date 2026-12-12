/**
 * OpenAPI description of the API, served at /docs on staging and in development (never in production).
 * Written by hand so the routes keep their own zod validation untouched; test/docs.test.ts fails if a
 * route is added without an entry here.
 */
import { MAX_QUOTE, MIN_QUOTE } from "./modules/bookings/rules.js";
import { MIN_WITHDRAWAL } from "./modules/payments/service.js";

type Schema = Record<string, unknown>;
type Who = "public" | "customer" | "provider" | "customer|provider";
type Op = { tag: string; summary: string; who: Who; body?: Schema; query?: Record<string, Schema>; ok?: number; notes?: string };

const str = (extra: Schema = {}): Schema => ({ type: "string", ...extra });
const uuid = str({ format: "uuid" });
const when = str({ format: "date-time", example: "2026-12-20T09:00:00+01:00" });
const int = (extra: Schema = {}): Schema => ({ type: "integer", ...extra });
const obj = (properties: Record<string, Schema>, required: string[] = []): Schema => ({ type: "object", properties, ...(required.length ? { required } : {}) });
const role = str({ enum: ["customer", "provider"], default: "customer" });
const photos: Schema = { type: "array", maxItems: 6, items: str({ format: "uri" }), default: [] };
const roleQuery = { role };
const page = (max: number) => ({ before: str({ format: "date-time", description: "Load items older than this" }), limit: int({ minimum: 1, maximum: max }) });

const ops: Record<string, Op> = {
  // Sign-in
  "POST /v1/auth/otp/request": {
    tag: "Sign-in",
    who: "public",
    ok: 202,
    summary: "Send a 6-digit sign-in code by email or SMS",
    notes: "Give exactly one of `email` or `phone`. Customers get an account on first sign-in; providers must already exist. The answer is the same whether or not an account exists.",
    body: obj({ role, email: str({ format: "email", example: "you@example.com" }), phone: str({ example: "08031234567" }) }),
  },
  "POST /v1/auth/otp/verify": {
    tag: "Sign-in",
    who: "public",
    summary: "Check the code and sign in",
    notes: "Returns `accessToken` (paste it into **Authorize** above) and sets the refresh cookie. New customers must send `name`.",
    body: obj({ role, email: str({ format: "email" }), phone: str(), code: str({ pattern: "^\\d{6}$" }), name: str({ minLength: 2, maxLength: 80 }) }, ["code"]),
  },
  "POST /v1/auth/refresh": { tag: "Sign-in", who: "public", summary: "New access token from the refresh cookie", notes: "Needs header `x-requested-with: alihome`. Customer and provider sessions use separate cookies.", query: roleQuery },
  "POST /v1/auth/logout": { tag: "Sign-in", who: "public", summary: "Sign out (ends the session and clears its cookie)", notes: "Needs header `x-requested-with: alihome`.", query: roleQuery },
  "GET /v1/me": { tag: "Sign-in", who: "customer|provider", summary: "The signed-in account" },

  // Catalog
  "GET /v1/catalog/categories": { tag: "Services", who: "public", summary: "Service categories" },
  "GET /v1/catalog/listings": { tag: "Services", who: "public", summary: "Live services with provider, rating and review count" },
  "GET /v1/catalog/listings/{slug}": { tag: "Services", who: "public", summary: "One service" },
  "GET /v1/catalog/listings/{slug}/reviews": { tag: "Services", who: "public", summary: "Published reviews for a service" },

  // Addresses
  "GET /v1/me/addresses": { tag: "Addresses", who: "customer", summary: "Saved addresses" },
  "POST /v1/me/addresses": {
    tag: "Addresses",
    who: "customer",
    summary: "Add or update an address",
    body: obj(
      { id: { ...uuid, description: "Send to update an existing address" }, label: str({ example: "Home" }), line: str({ example: "12 Admiralty Way, Lekki Phase 1" }), short: str({ example: "Lekki Phase 1" }), area: str({ example: "Lekki" }), icon: str({ enum: ["home", "building", "heart"] }), primary: { type: "boolean" } },
      ["label", "line", "short", "area"],
    ),
  },
  "DELETE /v1/me/addresses/{id}": { tag: "Addresses", who: "customer", summary: "Remove an address" },

  // Bookings
  "GET /v1/bookings": { tag: "Bookings", who: "customer|provider", summary: "My bookings (customer) or jobs (provider)", query: { tab: str({ enum: ["active", "completed", "cancelled"] }), ...page(50) } },
  "GET /v1/bookings/{id}": { tag: "Bookings", who: "customer|provider", summary: "One booking with its quotation and payment" },
  "POST /v1/bookings": {
    tag: "Bookings",
    who: "customer",
    ok: 201,
    summary: "Request a quote from a provider",
    body: obj({ listingSlug: str({ example: "deep-home-cleaning" }), description: str({ minLength: 10, maxLength: 2000 }), photos, addressId: uuid, date: when }, ["listingSlug", "description", "addressId", "date"]),
  },
  "POST /v1/bookings/{id}/quotation": {
    tag: "Bookings",
    who: "provider",
    summary: "Send an official quotation",
    body: obj({ amount: int({ minimum: MIN_QUOTE, maximum: MAX_QUOTE, description: "Naira" }), date: when, notes: str(), scope: str(), supplies: str(), validHours: int({ enum: [24, 48, 168] }) }, ["amount", "date", "validHours"]),
  },
  "POST /v1/bookings/{id}/quotation/respond": {
    tag: "Bookings",
    who: "customer",
    summary: "Accept or decline the quotation",
    notes: "`addressId` picks the job address; needed when an offer from chat has no address yet (`address_required`).",
    body: obj({ accept: { type: "boolean" }, addressId: uuid }, ["accept"]),
  },
  "POST /v1/bookings/offer": {
    tag: "Bookings",
    who: "provider",
    ok: 201,
    summary: "Send an offer from a chat (no request needed)",
    notes: "Creates the order already quoted, with the quotation card in the conversation. The customer accepts and pays it like any quotation. Uses the provider's first live service unless `listingSlug` is given.",
    body: obj(
      { threadId: uuid, listingSlug: str({ example: "deep-home-cleaning" }), description: str({ maxLength: 2000 }), amount: int({ minimum: MIN_QUOTE, maximum: MAX_QUOTE, description: "Naira" }), date: when, notes: str(), scope: str(), validHours: int({ enum: [24, 48, 168] }) },
      ["threadId", "amount", "date", "validHours"],
    ),
  },
  "POST /v1/bookings/{id}/decline": { tag: "Bookings", who: "provider", summary: "Decline a request", body: obj({ reason: str({ maxLength: 300 }) }) },
  "POST /v1/bookings/{id}/start": { tag: "Bookings", who: "provider", summary: "Mark the job as started (after payment)" },
  "POST /v1/bookings/{id}/done": { tag: "Bookings", who: "provider", summary: "Mark the job as done; payment is released 3 days later unless the customer complains" },
  "POST /v1/bookings/{id}/remind-payment": { tag: "Bookings", who: "provider", summary: "Remind the customer to pay" },
  "POST /v1/bookings/{id}/confirm": { tag: "Bookings", who: "customer", summary: "Confirm the job is done (releases payment now)" },
  "POST /v1/bookings/{id}/cancel": { tag: "Bookings", who: "customer", summary: "Cancel a booking (refund if paid)", body: obj({ reason: str({ minLength: 3, maxLength: 300 }) }, ["reason"]) },

  // Chat
  "GET /v1/threads": { tag: "Chat", who: "customer|provider", summary: "My conversations" },
  "POST /v1/threads": { tag: "Chat", who: "customer", summary: "Open (or reuse) a conversation with a provider", body: obj({ providerId: uuid }, ["providerId"]) },
  "GET /v1/threads/{id}/messages": { tag: "Chat", who: "customer|provider", summary: "Messages, newest first", query: page(100) },
  "POST /v1/threads/{id}/messages": { tag: "Chat", who: "customer|provider", ok: 201, summary: "Send a message (also delivered in real time over Socket.IO at /realtime)", body: obj({ text: str({ minLength: 1, maxLength: 2000 }), clientId: str() }, ["text"]) },
  "POST /v1/threads/{id}/read": { tag: "Chat", who: "customer|provider", summary: "Mark the conversation as read" },

  // Payments
  "POST /v1/payments/initialize": {
    tag: "Payments",
    who: "customer",
    summary: "Start a Paystack payment for an accepted quotation",
    notes: "Returns the Paystack page to send the customer to. Answers 503 until Paystack keys are set on the server.",
    body: obj({ bookingId: uuid, channel: str({ enum: ["card", "transfer", "ussd"] }), email: str({ format: "email" }) }, ["bookingId"]),
  },
  "GET /v1/payments/verify/{reference}": { tag: "Payments", who: "customer", summary: "Check a payment after returning from Paystack" },
  "POST /v1/webhooks/paystack": { tag: "Payments", who: "public", summary: "Paystack webhook (signed by Paystack; not for manual use)" },
  "GET /v1/payments/banks": { tag: "Wallet", who: "provider", summary: "Nigerian banks (from Paystack)" },
  "GET /v1/provider/banks": { tag: "Wallet", who: "provider", summary: "My payout bank accounts" },
  "POST /v1/provider/banks": { tag: "Wallet", who: "provider", ok: 201, summary: "Add a payout bank account (name checked with Paystack)", body: obj({ bankCode: str({ example: "058" }), accountNumber: str({ pattern: "^\\d{10}$" }) }, ["bankCode", "accountNumber"]) },
  "DELETE /v1/provider/banks/{id}": { tag: "Wallet", who: "provider", summary: "Remove a bank account" },
  "GET /v1/provider/wallet": { tag: "Wallet", who: "provider", summary: "Balance, money held until jobs are confirmed, and history" },
  "POST /v1/provider/withdrawals": { tag: "Wallet", who: "provider", ok: 201, summary: "Withdraw to a bank account", body: obj({ amount: int({ minimum: MIN_WITHDRAWAL, description: "Naira" }), bankId: uuid }, ["amount", "bankId"]) },

  // Reviews and complaints
  "POST /v1/bookings/{id}/review": {
    tag: "Reviews & complaints",
    who: "customer",
    ok: 201,
    summary: "Review a finished job",
    body: obj({ stars: int({ minimum: 1, maximum: 5 }), tags: { type: "array", items: str(), maxItems: 6 }, text: str({ maxLength: 1000 }), photos }, ["stars"]),
  },
  "POST /v1/complaints": {
    tag: "Reviews & complaints",
    who: "customer",
    ok: 201,
    summary: "Report a problem with a job (holds the payment)",
    body: obj({ bookingId: uuid, reason: str({ example: "Job not finished" }), details: str({ minLength: 10 }), photos, want: str({ enum: ["fix", "partial", "full"] }) }, ["bookingId", "reason", "details"]),
  },
  "GET /v1/complaints": { tag: "Reviews & complaints", who: "customer|provider", summary: "My complaints" },
  "POST /v1/complaints/{id}/response": { tag: "Reviews & complaints", who: "provider", summary: "Provider's side of a complaint", body: obj({ text: str({ minLength: 10 }), photos }, ["text"]) },

  // Notifications
  "GET /v1/notifications": { tag: "Notifications", who: "customer|provider", summary: "My notifications", query: page(50) },
  "POST /v1/notifications/{id}/read": { tag: "Notifications", who: "customer|provider", summary: "Mark one as read" },
  "POST /v1/notifications/read-all": { tag: "Notifications", who: "customer|provider", summary: "Mark all as read" },

  // Service
  "GET /health": { tag: "Service", who: "public", summary: "The API process is up" },
  "GET /ready": { tag: "Service", who: "public", summary: "Database and Redis are reachable" },
};

const REPORT = `
**Staging API for Alihome.** Everything on this page runs on the real server and database that
the test website (https://alihome.vercel.app) uses. Nothing here is mock data.

### Progress by milestone
| Milestone | What it covers | Status |
|---|---|---|
| 1 | Accounts (email or phone code), sessions, real-time chat | Done, live on staging |
| 2 | Quote requests, official quotations, accept or decline, bookings | Done, live on staging |
| 3 | Paystack payments held until the job is confirmed, auto-release after 3 days, provider wallet, bank accounts, withdrawals | Built and tested; switches on when Paystack keys are added to the server |
| 4 | Reviews, complaints and disputes, notifications | Done, live on staging |
| 5 | Admin desk (approve providers, handle disputes, settings) | Next |

### Waiting on
- **Email delivery (SMTP):** email codes are sent once the SMTP details are added on the server. Until then, email sign-in answers "being set up".
- **Paystack test keys:** payments, bank lookup and withdrawals answer "Payments aren't switched on yet" until then.
- **SMS (Termii):** for phone-number codes.

### How to try it here
1. Open **Sign-in**, use *POST /v1/auth/otp/request* with your email (once SMTP is on), then *POST /v1/auth/otp/verify* with the code.
2. Copy \`accessToken\` from the answer, click **Authorize** at the top and paste it.
3. Every endpoint marked with a lock now runs as you. Customer and provider accounts are separate.

Errors always look like \`{"error": {"code": "...", "message": "..."}}\`, with \`details\` listing the fields to fix.
`.trim();

const err: Schema = obj({ error: obj({ code: str(), message: str(), details: {} }, ["code", "message"]) }, ["error"]);
const errors = (op: Op) => ({
  400: { description: "Invalid input (see `details`)", content: { "application/json": { schema: err } } },
  ...(op.who === "public" ? {} : { 401: { description: "Not signed in" }, 403: { description: "Wrong account type for this action" } }),
  429: { description: "Too many requests; see the Retry-After header" },
});
const WHO: Record<Exclude<Who, "public">, string> = { customer: "Customer account.", provider: "Provider account.", "customer|provider": "Customer or provider account." };

export function openApiDocument() {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const [key, op] of Object.entries(ops)) {
    const [method, path] = key.split(" ") as [string, string];
    const params = [...path.matchAll(/\{(\w+)\}/g)].map((m) => ({ name: m[1], in: "path", required: true, schema: m[1] === "id" ? uuid : str() }));
    const query = Object.entries(op.query ?? {}).map(([name, schema]) => ({ name, in: "query", required: false, schema }));
    (paths[path] ??= {})[method.toLowerCase()] = {
      tags: [op.tag],
      summary: op.summary,
      description: [op.who === "public" ? "" : `**Sign-in needed:** ${WHO[op.who]}`, op.notes ?? ""].filter(Boolean).join("\n\n") || undefined,
      ...(op.who === "public" ? {} : { security: [{ bearer: [] }] }),
      ...(params.length || query.length ? { parameters: [...params, ...query] } : {}),
      ...(op.body ? { requestBody: { required: true, content: { "application/json": { schema: op.body } } } } : {}),
      responses: { [op.ok ?? 200]: { description: "OK" }, ...errors(op) },
    };
  }
  return {
    openapi: "3.0.3",
    info: { title: "Alihome API (staging)", version: "milestones 1-4", description: REPORT },
    servers: [{ url: "/", description: "This server" }],
    tags: ["Sign-in", "Services", "Addresses", "Bookings", "Chat", "Payments", "Wallet", "Reviews & complaints", "Notifications", "Service"].map((name) => ({ name })),
    components: { securitySchemes: { bearer: { type: "http", scheme: "bearer", description: "The accessToken from POST /v1/auth/otp/verify" } } },
    paths,
  };
}

/** "POST /v1/bookings/{id}" for each documented route, to compare with the routes the app registers. */
export const documentedRoutes = () => Object.keys(ops);
