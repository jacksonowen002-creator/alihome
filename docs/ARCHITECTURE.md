# Alihome backend architecture

> **Status:** all milestones are built and live. This is the original design; some services named below were replaced or not
> added. As it runs today: the website and the API are on one VPS, payments go through Flutterwave, email through SMTP,
> push notifications through the browsers' own push service, photos are stored on the VPS, and SMS is switched off.

How the API is built, what protects it, and the order it is delivered in. Business rules are in
[BACKEND.md](BACKEND.md); setup steps are in [server/README.md](../server/README.md).

## 1. Shape of the system

```
 Browser / PWA (Next.js on Vercel, CDN-cached pages)
        │  HTTPS (REST, JSON)               │  WebSocket (Socket.IO, path /realtime)
        ▼                                   ▼
 ┌──────────────────────── API (Node 22, Fastify) ───────────────────────┐
 │  helmet · CORS allowlist · body limit · rate limits · zod validation  │
 │  modules: auth · chat (+ realtime) · catalog · bookings* · payments*  │
 │           disputes* · notifications* · admin*                         │
 └───────┬──────────────────────┬───────────────────────────┬───────────┘
         │ SQL (pool)           │ cache, counters, pub/sub  │ outbound HTTPS
         ▼                      ▼                           ▼
   PostgreSQL               Redis                Termii (SMS) · Paystack* · R2 storage*
   (source of truth)        (shared state)       Resend (email)* · FCM (push)*
                                                  * later milestones
```

- **One API service, stateless.** Any instance can serve any request. Redis carries rate-limit counters,
  cache entries and Socket.IO events between instances, so it scales horizontally.
- **Separate from Vercel** because chat needs long-lived WebSocket connections, which serverless
  functions can't hold. The frontend stays on Vercel; the API runs as a container (Railway, Render, Fly.io
  or a VPS).
- **Same registrable domain in production:** `alihome.ng` (site) and `api.alihome.ng` (API). This lets
  the refresh cookie be `SameSite=Lax`, which works in every browser including Safari.

Code: `server/` (own `package.json`; excluded from the Next.js build).

| Layer | Choice | Why |
| --- | --- | --- |
| Runtime | Node 22 LTS, TypeScript (strict) | Same language as the frontend; types shared by shape |
| HTTP | Fastify 5 | Fast, schema-friendly, mature security plugins |
| Database | PostgreSQL 16+ via Drizzle ORM | Transactions for money; typed queries; SQL migrations reviewed in git |
| Realtime | Socket.IO 4 + Redis adapter | Reconnection, rooms, acknowledgements; works across instances |
| Cache / limits | Redis 7 | Shared counters and cache; required in production |
| Validation | zod | Every input parsed and stripped of unknown keys |
| Tokens | jose (JWT HS256) + opaque refresh tokens | Standard, audited library |
| Tests | Vitest against a real PostgreSQL | Same migrations as production |

## 2. Security

**Identity**
- Phone sign-in with a 6-digit code. Codes are random (`crypto.randomInt`), stored only as an HMAC with a
  server pepper, expire in 10 minutes, work once, and lock after 5 guesses (counted atomically, so parallel
  guesses can't exceed it).
- The response is identical whether or not an account exists, so phone numbers can't be enumerated.
  Unknown providers get no SMS (no cost, no leak).
- SMS cost abuse ("SMS pumping"): Nigerian numbers only, 1 code a minute and 5 an hour per number, 20
  sign-in calls per 15 minutes per IP, and a daily cap across all numbers.
- Access token: JWT, 15 minutes, algorithm pinned to HS256, issuer and audience checked. Sent as
  `Authorization: Bearer` and in the socket handshake; kept in memory by the frontend, never in storage.
- Refresh token: 256-bit random, `httpOnly`, `Secure`, `SameSite=Lax`, path `/v1/auth`, stored hashed,
  **rotated on every use**. Reusing an old one revokes every token from that sign-in (stolen-token
  detection). Cookie endpoints require the `X-Requested-With: alihome` header (CSRF protection).
- Admin sign-in (milestone 5): email and password (argon2id) with TOTP two-factor, separate short session.

**Authorization**
- Every route states who may call it. Resources are checked for ownership in the service layer; a
  resource that isn't yours answers 404, the same as one that doesn't exist, so ids can't be probed.
- Money-changing rules (status transitions, amounts, refunds) are enforced on the server only.

**Transport and input**
- HTTPS only, HSTS (2 years, preload). Helmet headers; the API's CSP is `default-src 'none'`.
- CORS allowlist from configuration; WebSocket origins use the same list.
- Body limit 64 KB (files go straight to storage with pre-signed URLs, not through the API). Prototype
  pollution in JSON is rejected. Socket frames are capped at 16 KB.
- All SQL is parameterised by the ORM.

**Secrets and data**
- Configuration is validated at start-up; the API refuses to start with weak secrets, without Redis, or
  with the development SMS sender in production.
- Logs redact authorization headers, cookies and set-cookie. Phone numbers are masked in logs.
- Errors return a code and a safe message; stack traces and internals never reach clients.
- PostgreSQL: TLS connections, least-privilege database user for the app, daily backups with
  point-in-time recovery. KYC documents (milestone 5) in a private bucket, served by short-lived signed URLs.

**Chat-specific**
- A message reaches only the two people in the conversation (per-user rooms, membership checked on every
  event). Messages that break the stay-in-Alihome rules are flagged for the admin, not blocked
  (`server/src/lib/contact.ts`): phone numbers, emails, links, bank details, cash or paying outside,
  another app, asking for contact details, abuse, trading reviews, and the admin's own watch words.
  Text is read without accents, look-alike letters or spread-out spelling ("c-a-sh", "c4sh"), and
  that spelling is itself a reason. Admins are alerted about money, hidden spelling, abuse, and
  anyone flagged again after a warning (`user_warnings` counts warnings per person).

## 3. Rate limits

| What | Limit | Key |
| --- | --- | --- |
| Any API call | 300 / minute | user when signed in, otherwise IP |
| Sign-in endpoints | 20 / 15 minutes | IP |
| OTP per phone | 1 / minute, 5 / hour | phone + role |
| OTP all phones | 5,000 / day | global |
| Chat messages | 10 / 10 seconds | user |
| Typing events | 1 / 2 seconds | user + conversation |
| Socket events (any) | 30 / 10 seconds, then disconnect | socket |

Signed-in users are limited by account rather than IP because many Nigerian mobile users share carrier IPs.
Responses include `Retry-After`. Behind the load balancer, `TRUST_PROXY` must equal the number of proxies
so the client IP can't be spoofed with `X-Forwarded-For`.

## 4. Caching

| Data | Where | Lifetime | Invalidation |
| --- | --- | --- | --- |
| Public catalog (categories, listings, site settings) | Redis; browsers ask every time (`Cache-Control: no-cache`) | 5 min | Admin change deletes the key, so it shows on the next page load |
| Conversation membership | Redis | 1 hour | Never changes once created |
| Pages that are the same for everyone | Next.js static/ISR on Vercel | per page | Revalidate on admin change |
| Anything personal (bookings, chat, wallet) | **not cached** (`Cache-Control: no-store`) | — | — |

Cache keys are versioned (`cache:v1:`), so a response-shape change bumps the version instead of
flushing Redis.

## 5. Realtime chat

- Client connects to `/realtime` with the access token. The server joins it to the room `u:<userId>`.
- Sending works over HTTP (`POST /v1/threads/:id/messages`) or the socket (`message:send` with an
  acknowledgement). Either way the message is saved first, then pushed to both people's rooms, so every
  device of both users updates. `clientId` makes retries safe (no duplicates).
- Events: `message:new`, `typing`, `thread:read`, `auth:expired` (the client reconnects with a new token).
- Short disconnections are recovered automatically (Socket.IO connection-state recovery, 2 minutes);
  longer ones reload history over HTTP.
- Offline users get a push notification (milestone 4).

## 6. Data and migrations

- Schema in `server/src/db/schema.ts`; SQL migrations in `server/migrations`, generated with
  `npm run db:generate`, reviewed in pull requests, applied with `npm run migrate` before each deploy.
  Migrations are additive first (expand, then contract) so deploys don't need downtime.
- Money is stored in whole naira as integers, never floats. Every payment state change happens in one
  transaction with a row lock, and Paystack webhooks are idempotent by reference.
- Scheduled work (auto-release after 3 days, refund retries) runs in a once-a-minute sweep inside the API.
  Every item is re-checked under a row lock and claimed before any call to Paystack, so it is safe to run
  twice or on several servers at once. No extra queue service to run.
- The provider wallet is a ledger (`wallet_entries`): earnings in, withdrawals out, never edited or deleted.
  Unique indexes allow one held payment and one earning per booking, whatever retries or races happen.

## 7. Operations

Health checks, graceful shutdown and structured logs exist now. The rest is set up by milestone 6.

- **Health:** `/health` (process up) and `/ready` (database and Redis reachable) for the load balancer.
- **Graceful shutdown:** on deploy the API stops accepting, finishes in-flight requests, closes sockets.
- **Logs:** structured JSON with request ids; shipped to the host's log service.
- **Errors and uptime:** Sentry for errors, an uptime monitor on `/ready`.
- **Environments:** local (embedded PostgreSQL, memory cache), staging (real services, Paystack test
  mode), production. Same container image for staging and production.
- **CI:** type-check, tests and migration check on every pull request; deploy main to staging,
  promote to production by hand.

## 8. Delivery plan

Each milestone is deployed to staging and shown to the client before the next starts.

| # | Milestone | What the client sees |
| --- | --- | --- |
| 1 | **Accounts and real-time chat** (built, tested) | Real phone sign-in; two phones chatting live; typing and read receipts |
| 2 | Requests, quotations and bookings (API built and tested; photo uploads wait for the storage account) | A real request, an official quotation, accept and track |
| 3 | Payments: Paystack, held money, 3-day auto-release, refunds, wallet, withdrawals (API built and tested; waits for Paystack test keys) | Paying in test mode, money held and released, wallet balance |
| 4 | Disputes, complaints, reviews; notifications (SMS, email, push) (disputes, reviews and in-app notifications built and tested; SMS, email and push wait for the accounts) | The full unhappy-customer flow; alerts on the phone |
| 5 | Admin desk on real data, provider onboarding and KYC, banners and locations, audit log | Ernest running the platform with 2FA |
| 6 | Hardening and launch: load test, security review, backups drill, monitoring | Go-live checklist signed off |
