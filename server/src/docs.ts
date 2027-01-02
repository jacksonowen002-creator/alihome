/**
 * OpenAPI description of the API, served at /docs on staging and in development (never in production).
 * Written by hand so the routes keep their own zod validation untouched; test/docs.test.ts fails if a
 * route is added without an entry here.
 */
import { MAX_QUOTE, MIN_QUOTE } from "./modules/bookings/rules.js";
import { MIN_WITHDRAWAL } from "./modules/payments/service.js";

type Schema = Record<string, unknown>;
type Who = "public" | "customer" | "provider" | "customer|provider" | "customer|provider|admin" | "admin";
type Op = { tag: string; summary: string; who: Who; body?: Schema; /** The body is a photo, not JSON. */ image?: boolean; query?: Record<string, Schema>; ok?: number; notes?: string };

const str = (extra: Schema = {}): Schema => ({ type: "string", ...extra });
const uuid = str({ format: "uuid" });
const when = str({ format: "date-time", example: "2026-12-20T09:00:00+01:00" });
const int = (extra: Schema = {}): Schema => ({ type: "integer", ...extra });
const obj = (properties: Record<string, Schema>, required: string[] = []): Schema => ({ type: "object", properties, ...(required.length ? { required } : {}) });
const role = str({ enum: ["customer", "provider", "admin"], default: "customer" });
const photo = str({ description: "The url from POST /v1/uploads", example: "/v1/files/….webp" });
const photos: Schema = { type: "array", maxItems: 6, items: photo, default: [] };
/** Complaint and dispute evidence: uploaded photos, or JPEG/PNG/WebP data URLs (under 500 KB each). */
const evidence: Schema = { type: "array", maxItems: 4, items: str({ description: "url from POST /v1/uploads, or data:image/jpeg|png|webp;base64,…" }), default: [] };
const contactBody = { email: str({ format: "email" }), phone: str({ example: "08031234567" }) };
const roleQuery = { role };
const page = (max: number) => ({ before: str({ format: "date-time", description: "Load items older than this" }), limit: int({ minimum: 1, maximum: max }) });

const ops: Record<string, Op> = {
  // Sign-in
  "POST /v1/auth/otp/request": {
    tag: "Sign-in",
    who: "public",
    ok: 202,
    summary: "Send a 6-digit sign-in code by email or SMS",
    notes: "Give exactly one of `email` or `phone`. Customers get an account on first sign-in; providers and admins must already exist (admins use email only). The answer is the same whether or not an account exists.",
    body: obj({ role, email: str({ format: "email", example: "you@example.com" }), phone: str({ example: "08031234567" }) }),
  },
  "POST /v1/auth/otp/verify": {
    tag: "Sign-in",
    who: "public",
    summary: "Check the code and sign in",
    notes:
      "Returns `accessToken` (paste it into **Authorize** above) and sets the refresh cookie. New customers must send `name`; `created` is true when this made their account. The site's main log in sends role `customer` with `account: \"any\"`: a phone or email that only has a provider account opens that account (`user.role` says which was opened), and one with both answers 409 `choose_account` without using up the code, to be sent again with `account` set to `provider` or `customer`.",
    body: obj({ role, email: str({ format: "email" }), phone: str(), code: str({ pattern: "^\\d{6}$" }), name: str({ minLength: 2, maxLength: 80 }), account: str({ enum: ["any", "customer", "provider"] }) }, ["code"]),
  },
  "POST /v1/auth/refresh": { tag: "Sign-in", who: "public", summary: "New access token from the refresh cookie", notes: "Needs header `x-requested-with: alihome`. Customer, provider and admin sessions use separate cookies. Admin sessions end 12 hours after signing in.", query: roleQuery },
  "POST /v1/auth/switch": {
    tag: "Sign-in",
    who: "public",
    summary: "Move to the person's other account (customer to provider, or back) without a new code",
    notes:
      "Needs header `x-requested-with: alihome` and the refresh cookie of the account in `role`. Opens the account of the other kind on the phone or email the log in code was sent to, ends the session it came from, clears its cookie and sets the other one. A provider without a customer account gets one; a customer without a provider account gets 404 `no_provider_account`. 409 `login_again` when the session can't say how the person logged in. Sign-in, refresh and this route answer `canSwitch`: whether the move would work.",
    query: roleQuery,
  },
  "POST /v1/auth/logout": { tag: "Sign-in", who: "public", summary: "Sign out (ends the session and clears its cookie)", notes: "Needs header `x-requested-with: alihome`.", query: roleQuery },
  "GET /v1/me": { tag: "Sign-in", who: "customer|provider", summary: "The signed-in account" },

  // Account
  "PATCH /v1/me": {
    tag: "Account",
    who: "customer|provider",
    summary: "Change name, photo, email switches; providers also availability and working days",
    notes: "`available: false` hides a provider's services and stops new requests; current jobs continue. `days` is Monday to Sunday.",
    body: obj({ name: str({ minLength: 2, maxLength: 80 }), avatarUrl: { ...photo, nullable: true }, prefs: obj({ email: { type: "boolean" }, offers: { type: "boolean" } }), available: { type: "boolean" }, days: { type: "array", minItems: 7, maxItems: 7, items: { type: "boolean" } } }),
  },
  "POST /v1/me/contact/request": { tag: "Account", who: "customer|provider", ok: 202, summary: "Add or change phone or email: sends a code to the new one", body: obj(contactBody) },
  "POST /v1/me/contact/verify": { tag: "Account", who: "customer|provider", summary: "Check that code and save the new phone or email", notes: "The old email gets a warning.", body: obj({ ...contactBody, code: str({ pattern: "^\\d{6}$" }) }, ["code"]) },
  "POST /v1/me/logout-all": { tag: "Account", who: "customer|provider", summary: "Sign out on every device, at once" },
  "POST /v1/me/delete": {
    tag: "Account",
    who: "customer|provider",
    summary: "Delete my account",
    notes: "Removes name, contacts, photo, addresses, bank accounts and ID documents. 409 while a booking, dispute or wallet money is open. Bookings and payments stay for the books, without the name.",
    body: obj({ confirm: str({ enum: ["DELETE"] }) }, ["confirm"]),
  },
  "GET /v1/me/own-provider": { tag: "Account", who: "customer", summary: "The provider profile that belongs to the same person (same phone or email), or null" },
  "GET /v1/me/favorites": { tag: "Account", who: "customer", summary: "Saved services (slugs)" },
  "PUT /v1/me/favorites/{slug}": { tag: "Account", who: "customer", summary: "Save a service" },
  "DELETE /v1/me/favorites/{slug}": { tag: "Account", who: "customer", summary: "Remove a saved service" },

  // Photos
  "POST /v1/uploads": {
    tag: "Photos",
    who: "customer|provider",
    ok: 201,
    image: true,
    summary: "Upload a photo (the raw image as the request body)",
    notes: "JPEG, PNG or WebP, up to 8 MB; admins can upload too. Saved as WebP, at most 1600 px, with location data removed. Use the returned `url` in bookings, chat, reviews, complaints and services: only your own uploads are accepted. Unused photos are deleted after 24 hours. 60 an hour, 200 a day.",
  },
  "GET /v1/files/{name}": { tag: "Photos", who: "public", summary: "A photo (the link is random and can't be guessed)" },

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
    summary: "Send an official quotation, or update one the customer hasn't answered",
    body: obj({ amount: int({ minimum: MIN_QUOTE, maximum: MAX_QUOTE, description: "Naira" }), date: when, notes: str(), scope: str(), supplies: str(), validHours: int({ enum: [24, 48, 168] }) }, ["amount", "date", "validHours"]),
  },
  "POST /v1/bookings/{id}/quotation/respond": {
    tag: "Bookings",
    who: "customer",
    summary: "Accept or decline the quotation",
    notes: "`addressId` picks the job address; needed when an offer from chat has no address yet (`address_required`). Send `quotationRef` (shown on the quotation) so a price that changed meanwhile is never accepted by mistake.",
    body: obj({ accept: { type: "boolean" }, addressId: uuid, quotationRef: str({ example: "AH-QT-512" }) }, ["accept"]),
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
  "POST /v1/bookings/{id}/reschedule": { tag: "Bookings", who: "customer|provider", summary: "Propose a new start time for a paid job that hasn't started", body: obj({ date: when, note: str({ maxLength: 200 }) }, ["date"]) },
  "POST /v1/bookings/{id}/reschedule/respond": { tag: "Bookings", who: "customer|provider", summary: "Accept or refuse the proposed time (the proposer can send accept: false to take it back)", body: obj({ accept: { type: "boolean" } }, ["accept"]) },
  "POST /v1/bookings/{id}/cancel": { tag: "Bookings", who: "customer|provider", summary: "Cancel before the job starts (full refund if paid)", body: obj({ reason: str({ minLength: 3, maxLength: 300 }) }, ["reason"]) },

  // Chat
  "GET /v1/threads": { tag: "Chat", who: "customer|provider", summary: "My conversations (messages=100 also returns the last messages of each)", query: { messages: int({ minimum: 0, maximum: 100 }) } },
  "POST /v1/threads": { tag: "Chat", who: "customer", summary: "Open (or reuse) a conversation with a provider", body: obj({ providerId: uuid }, ["providerId"]) },
  "GET /v1/threads/{id}/messages": { tag: "Chat", who: "customer|provider", summary: "Messages, newest first", query: page(100) },
  "POST /v1/threads/{id}/messages": { tag: "Chat", who: "customer|provider", ok: 201, summary: "Send a message (also delivered in real time over Socket.IO at /realtime)", notes: "Send `text` or `photo`.", body: obj({ text: str({ minLength: 1, maxLength: 2000 }), photo, clientId: str() }) },
  "POST /v1/threads/{id}/read": { tag: "Chat", who: "customer|provider", summary: "Mark the conversation as read" },

  // Payments
  "POST /v1/payments/initialize": {
    tag: "Payments",
    who: "customer",
    summary: "Start a payment for an accepted quotation",
    notes: "Returns the payment provider's page (Paystack or Flutterwave) to send the customer to. Answers 503 until the provider's keys are set on the server.",
    body: obj({ bookingId: uuid, channel: str({ enum: ["card", "transfer", "ussd"] }), email: str({ format: "email" }) }, ["bookingId"]),
  },
  "GET /v1/payments/verify/{reference}": { tag: "Payments", who: "customer", summary: "Check a payment after returning from the payment page. Flutterwave's return link also carries its transaction id: pass it as ?tx=" },
  "POST /v1/webhooks/paystack": { tag: "Payments", who: "public", summary: "Paystack webhook (signed by Paystack; not for manual use). 404 unless Paystack is the provider" },
  "POST /v1/webhooks/flutterwave": { tag: "Payments", who: "public", summary: "Flutterwave webhook (carries the secret hash; not for manual use). 404 unless Flutterwave is the provider" },
  "GET /v1/payments/banks": { tag: "Wallet", who: "provider", summary: "Nigerian banks (from the payment provider)" },
  "GET /v1/provider/banks": { tag: "Wallet", who: "provider", summary: "My payout bank accounts" },
  "POST /v1/provider/banks": { tag: "Wallet", who: "provider", ok: 201, summary: "Add a payout bank account (name checked with the bank)", body: obj({ bankCode: str({ example: "058" }), accountNumber: str({ pattern: "^\\d{10}$" }) }, ["bankCode", "accountNumber"]) },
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
    summary: "Report a problem with a job (with want: opens a dispute and holds the payment)",
    notes: "A dispute gives the provider 48 hours (respondBy) to give their side; they're reminded once when 24 hours are left.",
    body: obj({ bookingId: uuid, reason: str({ example: "Job not finished" }), details: str({ minLength: 10 }), photos: evidence, want: str({ enum: ["fix", "partial", "full"] }) }, ["bookingId", "reason", "details"]),
  },
  "GET /v1/complaints": { tag: "Reviews & complaints", who: "customer|provider", summary: "My complaints" },
  "POST /v1/complaints/{id}/response": { tag: "Reviews & complaints", who: "provider", summary: "Provider's side of a dispute (once)", body: obj({ text: str({ minLength: 10 }), photos: evidence }, ["text"]) },
  "POST /v1/complaints/{id}/messages": {
    tag: "Reviews & complaints",
    who: "customer|provider",
    summary: "Write in an open dispute's conversation, with photo evidence",
    notes: "Customer, provider and the Alihome team see every message; the other side is notified. The provider's first message counts as their side. 30 a day per person, 60 per dispute.",
    body: obj({ text: str({ minLength: 2, maxLength: 1000 }), photos: evidence }, ["text"]),
  },

  // Notifications
  "GET /v1/notifications": { tag: "Notifications", who: "customer|provider", summary: "My notifications", query: page(50) },
  "POST /v1/notifications/{id}/read": { tag: "Notifications", who: "customer|provider", summary: "Mark one as read" },
  "POST /v1/notifications/read-all": { tag: "Notifications", who: "customer|provider", summary: "Mark all as read" },
  "GET /v1/push/key": { tag: "Notifications", who: "public", summary: "The server's public push key, or null when push is switched off" },
  "POST /v1/push/subscriptions": { tag: "Notifications", who: "customer|provider|admin", ok: 204, summary: "Send this device push notifications", body: obj({ endpoint: str({ description: "From PushSubscription.toJSON(); only the browsers' own push services" }), keys: obj({ p256dh: str(), auth: str() }, ["p256dh", "auth"]) }, ["endpoint", "keys"]) },
  "POST /v1/push/unsubscribe": { tag: "Notifications", who: "customer|provider|admin", ok: 204, summary: "Stop push on this device", body: obj({ endpoint: str() }, ["endpoint"]) },

  // Support
  "POST /v1/support": {
    tag: "Support",
    who: "public",
    ok: 201,
    summary: "Write to the Alihome team",
    notes: "Works signed in or not. Visitors give `name` and `email` and get the answer by email. 5 an hour.",
    body: obj({ topic: str({ example: "Payments" }), message: str({ minLength: 10, maxLength: 2000 }), name: str(), email: str({ format: "email" }) }, ["topic", "message"]),
  },
  "GET /v1/support": { tag: "Support", who: "customer|provider", summary: "My messages to the team, with the answers" },
  "POST /v1/support/{id}/messages": { tag: "Support", who: "customer|provider", summary: "Reply in one of them (reopens it)", body: obj({ text: str({ minLength: 2, maxLength: 2000 }) }, ["text"]) },

  // A provider's services
  "GET /v1/provider/listings": { tag: "Provider services", who: "provider", summary: "My services with their status" },
  "POST /v1/provider/listings": {
    tag: "Provider services",
    who: "provider",
    summary: "Add a service, or update one (send its slug)",
    notes: "`submit: true` sends a new service to the admin for review (it needs at least one photo); `false` keeps a draft. Once approved, edits go live at once and the desk shows the service as edited. Up to 20 services. `work` holds up to 6 finished jobs, each a before photo, an after photo and a caption.",
    body: obj({ slug: str(), title: str({ minLength: 4, maxLength: 60 }), category: str({ example: "Cleaning" }), about: str({ maxLength: 1200 }), includes: { type: "array", items: str() }, areas: { type: "array", items: str() }, photos: { type: "array", maxItems: 8, items: photo }, work: { type: "array", maxItems: 6, items: obj({ before: photo, after: photo, caption: str({ maxLength: 80 }) }, ["before", "after"]) }, submit: { type: "boolean" } }, ["title", "category", "submit"]),
  },
  "POST /v1/provider/listings/{slug}/status": { tag: "Provider services", who: "provider", summary: "Pause, resume or delete a service", body: obj({ status: str({ enum: ["live", "paused", "deleted"] }) }, ["status"]) },

  // Provider applications and site settings (public)
  "GET /v1/provider-applications/{id}": {
    tag: "Admin desk",
    who: "public",
    summary: "Whether an application was decided",
    notes: "For the applicant's own page: `id` is the one returned when they applied. Answers `status` (`submitted`, `approved` or `rejected`), `reviewedAt`, and `note` (what to fix) when rejected.",
  },
  "POST /v1/provider-applications": {
    tag: "Admin desk",
    who: "public",
    ok: 201,
    summary: "Apply to become a provider",
    notes: "Documents are JPG, PNG or PDF data URLs, up to 3 MB each. One open application per phone number. The admin approves it on the desk, which creates the provider account and a draft service for the provider to finish.",
    body: obj(
      {
        name: str({ example: "Tunde Bakare" }),
        business: str({ example: "Sparkle Homes" }),
        phone: str({ example: "08031234567" }),
        email: str({ format: "email" }),
        category: str({ example: "Cleaning" }),
        state: str({ example: "Lagos" }),
        city: str({ example: "Lagos Island" }),
        areas: { type: "array", items: str({ example: "Lekki" }), minItems: 1 },
        experience: str({ example: "3–5 years" }),
        documents: obj({ nin: str({ description: "Government ID (data URL)" }), address: str({ description: "Proof of address (data URL)" }) }, ["nin", "address"]),
      },
      ["name", "business", "phone", "email", "category", "state", "city", "areas", "experience", "documents"],
    ),
  },
  "GET /v1/catalog/settings": { tag: "Services", who: "public", summary: "Live states and areas, categories and home banners (set on the admin desk; null until first saved)" },

  // Admin desk
  "GET /v1/admin/overview": { tag: "Admin desk", who: "admin", summary: "Dashboard: bookings and payments per month (12 months), commission, money held, open counts, latest activity" },
  "GET /v1/admin/log": { tag: "Admin desk", who: "admin", summary: "Audit log of admin actions" },
  "GET /v1/admin/customers": { tag: "Admin desk", who: "admin", summary: "Customer accounts" },
  "GET /v1/admin/providers": { tag: "Admin desk", who: "admin", summary: "Provider accounts and provider applications" },
  "POST /v1/admin/users/{id}/status": {
    tag: "Admin desk",
    who: "admin",
    summary: "Block, suspend or reactivate an account",
    notes: "`blocked` customers can't make new requests or payments (current jobs continue). `suspended` providers are hidden from search and signed out.",
    body: obj({ status: str({ enum: ["active", "blocked", "suspended"] }), note: str({ maxLength: 300 }) }, ["status"]),
  },
  "GET /v1/admin/applications/{id}/documents/{kind}": { tag: "Admin desk", who: "admin", summary: "An application's ID (`nin`) or proof of address (`address`) as a file: a PDF as sent, a photo resized for the screen" },
  "POST /v1/admin/applications/{id}/decision": {
    tag: "Admin desk",
    who: "admin",
    summary: "Approve or reject a provider application",
    notes: "Approving creates the provider account (signs in with the application's phone or email) and a draft service in its category and areas, which the provider completes and sends for review. Rejecting needs a `note` for the applicant.",
    body: obj({ approve: { type: "boolean" }, note: str({ maxLength: 300 }) }, ["approve"]),
  },
  "GET /v1/admin/bookings": { tag: "Admin desk", who: "admin", summary: "All bookings with quotations, payments and timelines" },
  "GET /v1/admin/bookings/{id}/messages": { tag: "Admin desk", who: "admin", summary: "The conversation behind a booking" },
  "POST /v1/admin/bookings/{id}/cancel": { tag: "Admin desk", who: "admin", summary: "Cancel a booking before the job starts (full refund if paid)", body: obj({ reason: str({ maxLength: 300 }) }, ["reason"]) },
  "POST /v1/admin/bookings/{id}/release": { tag: "Admin desk", who: "admin", summary: "Release the held payment of a job marked done that the customer hasn't confirmed" },
  "GET /v1/admin/withdrawals": { tag: "Admin desk", who: "admin", summary: "Provider withdrawal requests" },
  "POST /v1/admin/withdrawals/{id}": { tag: "Admin desk", who: "admin", summary: "Mark a withdrawal paid (after the bank transfer) or reject it (money returns to the wallet)", body: obj({ status: str({ enum: ["paid", "rejected"] }), note: str({ maxLength: 300 }) }, ["status"]) },
  "GET /v1/admin/complaints": { tag: "Admin desk", who: "admin", summary: "All complaints and disputes with notes" },
  "POST /v1/admin/complaints/{id}": {
    tag: "Admin desk",
    who: "admin",
    summary: "Add a note, change the status or record a refund",
    notes: "An open dispute (payment held) can't be resolved here: use the decision route.",
    body: obj({ status: str({ enum: ["open", "investigating", "refund_recorded", "resolved"] }), note: str({ maxLength: 1000 }), refund: int({ minimum: 1, description: "Naira" }) }),
  },
  "POST /v1/admin/complaints/{id}/decision": {
    tag: "Admin desk",
    who: "admin",
    summary: "Decide a dispute: release, fix, partial or full refund",
    notes: "409 while the provider still has time to respond and hasn't, unless override is true (both parties agree). Recorded in the admin log.",
    body: obj({ type: str({ enum: ["release", "fix", "partial", "full"] }), refund: int({ minimum: 1, description: "Naira, for a partial refund" }), note: str({ maxLength: 500 }), override: { type: "boolean", description: "Decide before the provider's deadline: both parties agree" } }, ["type", "note"]),
  },
  "POST /v1/admin/complaints/{id}/messages": { tag: "Admin desk", who: "admin", summary: "Write to both parties in a dispute's conversation (moves it to investigating)", body: obj({ text: str({ maxLength: 1000 }), photos: evidence }, ["text"]) },
  "GET /v1/admin/refunds": { tag: "Admin desk", who: "admin", summary: "Refunds the payment provider refused, or that stopped retrying: the customer is still waiting" },
  "POST /v1/admin/refunds/{id}": {
    tag: "Admin desk",
    who: "admin",
    summary: "Send a stuck refund again, or mark it refunded by hand (the provider's dashboard or bank transfer)",
    body: obj({ action: str({ enum: ["retry", "done_by_hand"] }) }, ["action"]),
  },
  "POST /v1/admin/reviews/{id}": { tag: "Admin desk", who: "admin", summary: "Hide or show a review (id is the booking's)", body: obj({ hidden: { type: "boolean" } }, ["hidden"]) },
  "GET /v1/admin/flagged-messages": { tag: "Admin desk", who: "admin", summary: "Chat messages that look like phone numbers, emails or bank accounts" },
  "GET /v1/admin/chats": { tag: "Admin desk", who: "admin", summary: "Chat monitoring: conversations with flagged messages nobody has checked, or all", query: { view: str({ enum: ["open", "all"], default: "open" }), q: str({ description: "Search the two names" }) } },
  "GET /v1/admin/chats/{id}": { tag: "Admin desk", who: "admin", summary: "One whole conversation with flag reasons (recorded in the admin log)" },
  "GET /v1/admin/chat-warnings": { tag: "Admin desk", who: "admin", summary: "Everyone who was warned about a chat: how many times, the last warning, and flags since", query: { q: str({ description: "Search the name" }) } },
  "GET /v1/admin/chat-warnings/{id}": { tag: "Admin desk", who: "admin", summary: "One person's warnings: when, which admin, why, and the words they were sent" },
  "GET /v1/admin/chat-rules": { tag: "Admin desk", who: "admin", summary: "The admin's chat watch words" },
  "PUT /v1/admin/chat-rules": { tag: "Admin desk", who: "admin", summary: "Replace the chat watch words: a message with one of them is flagged, however it is spelled", body: obj({ words: { type: "array", items: str({ maxLength: 40 }), maxItems: 100 } }, ["words"]) },
  "POST /v1/admin/chat-rules/recheck": { tag: "Admin desk", who: "admin", summary: "Read the last days of chat again with today's rules and flag what they now catch", body: obj({ days: { type: "integer", minimum: 1, maximum: 90, default: 30 } }) },
  "POST /v1/admin/chats/{id}/review": { tag: "Admin desk", who: "admin", summary: "Close the flags: no problem, or warn one person (they get a notification, and the warning is counted)", body: obj({ outcome: str({ enum: ["ok", "warned"] }), who: str({ enum: ["customer", "provider"], description: "Needed for warned" }), note: str({ maxLength: 250, description: "Shown to the person" }) }, ["outcome"]) },
  "GET /v1/admin/listings": { tag: "Admin desk", who: "admin", summary: "Services waiting for review, live, paused and rejected" },
  "POST /v1/admin/listings/{id}/decision": { tag: "Admin desk", who: "admin", summary: "Approve a service, or take it down with a reason", body: obj({ approve: { type: "boolean" }, note: str({ maxLength: 300, description: "Needed when rejecting; the provider sees it" }) }, ["approve"]) },
  "GET /v1/admin/tickets": { tag: "Admin desk", who: "admin", summary: "Support inbox" },
  "POST /v1/admin/tickets/{id}": { tag: "Admin desk", who: "admin", summary: "Reply to a support message, close or reopen it", body: obj({ text: str({ maxLength: 2000 }), open: { type: "boolean" } }) },
  "GET /v1/admin/team": { tag: "Admin desk", who: "admin", summary: "Who can open the desk" },
  "POST /v1/admin/team": { tag: "Admin desk", who: "admin", ok: 201, summary: "Add an admin (signs in with that email)", body: obj({ name: str(), email: str({ format: "email" }) }, ["name", "email"]) },
  "DELETE /v1/admin/team/{id}": { tag: "Admin desk", who: "admin", summary: "Remove an admin; their session ends at once" },
  "POST /v1/admin/announcements": { tag: "Admin desk", who: "admin", ok: 201, summary: "Put a message in every customer's or provider's notifications (5 a day)", body: obj({ to: str({ enum: ["customers", "providers"] }), title: str({ maxLength: 80 }), body: str({ maxLength: 300 }), href: str({ example: "/services" }) }, ["to", "title", "body", "href"]) },
  "GET /v1/admin/settings": { tag: "Admin desk", who: "admin", summary: "States and areas, categories and home banners as saved (null: nothing saved yet)" },
  "PUT /v1/admin/settings": {
    tag: "Admin desk",
    who: "admin",
    summary: "Save states and areas, categories and home banners",
    body: obj({ states: { type: "array", items: obj({ name: str(), live: { type: "boolean" }, areas: { type: "array", items: str() } }) }, categories: { type: "array", items: obj({ name: str(), icon: str(), live: { type: "boolean" } }) }, banners: { type: "array", items: obj({}) } }, ["states", "categories", "banners"]),
  },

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
| 3 | Payments (Paystack or Flutterwave) held until the job is confirmed, auto-release after 3 days, provider wallet, bank accounts, withdrawals | Built and tested; switches on when the payment keys are added to the server |
| 4 | Reviews, complaints and disputes, notifications | Done, live on staging |
| 5 | Admin desk: provider applications and approval, accounts (block, suspend), bookings, withdrawals, complaints and dispute decisions, reviews, site settings, audit log | Done |
| 6 | Photo uploads, provider services with review, rescheduling, provider cancellation, account settings and deletion, favourites, support inbox, email notifications, admin team and announcements | Done |

### Waiting on
- **Payment test keys (Paystack or Flutterwave):** payments, bank lookup and withdrawals answer "Payments aren't switched on yet" until then.
- **SMS (Termii):** for phone-number codes.

### How to try it here
1. Open **Sign-in**, use *POST /v1/auth/otp/request* with your email, then *POST /v1/auth/otp/verify* with the code from your inbox. For the admin desk use \`"role": "admin"\` with the admin email.
2. Copy \`accessToken\` from the answer, click **Authorize** at the top and paste it.
3. Every endpoint marked with a lock now runs as you. Customer, provider and admin accounts are separate.

Errors always look like \`{"error": {"code": "...", "message": "..."}}\`, with \`details\` listing the fields to fix.
`.trim();

const err: Schema = obj({ error: obj({ code: str(), message: str(), details: {} }, ["code", "message"]) }, ["error"]);
const errors = (op: Op) => ({
  400: { description: "Invalid input (see `details`)", content: { "application/json": { schema: err } } },
  ...(op.who === "public" ? {} : { 401: { description: "Not signed in" }, 403: { description: "Wrong account type for this action" } }),
  429: { description: "Too many requests; see the Retry-After header" },
});
const WHO: Record<Exclude<Who, "public">, string> = { customer: "Customer account.", provider: "Provider account.", "customer|provider": "Customer or provider account.", "customer|provider|admin": "Any signed-in account.", admin: "Admin account (email sign-in with `role: admin`)." };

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
      ...(op.image ? { requestBody: { required: true, content: Object.fromEntries(["image/jpeg", "image/png", "image/webp"].map((t) => [t, { schema: str({ format: "binary" }) }])) } } : {}),
      ...(op.body ? { requestBody: { required: true, content: { "application/json": { schema: op.body } } } } : {}),
      responses: { [op.ok ?? 200]: { description: "OK" }, ...errors(op) },
    };
  }
  return {
    openapi: "3.0.3",
    info: { title: "Alihome API (staging)", version: "milestones 1-6", description: REPORT },
    servers: [{ url: "/", description: "This server" }],
    tags: ["Sign-in", "Account", "Photos", "Services", "Provider services", "Addresses", "Bookings", "Chat", "Payments", "Wallet", "Reviews & complaints", "Notifications", "Support", "Admin desk", "Service"].map((name) => ({ name })),
    components: { securitySchemes: { bearer: { type: "http", scheme: "bearer", description: "The accessToken from POST /v1/auth/otp/verify" } } },
    paths,
  };
}

/** "POST /v1/bookings/{id}" for each documented route, to compare with the routes the app registers. */
export const documentedRoutes = () => Object.keys(ops);
