# Alihome API

Node + Fastify + PostgreSQL + Socket.IO. Design and security notes: [docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md).
Business rules: [docs/BACKEND.md](../docs/BACKEND.md).

## Run locally

```bash
cd server
npm install
cp .env.example .env        # then fill JWT_SECRET and HASH_PEPPER (command is in the file)
npm run dev:db              # terminal 1: local PostgreSQL on port 54329, migrated and seeded
npm run dev                 # terminal 2: API on http://127.0.0.1:4000
```

No Docker or PostgreSQL install is needed locally: `dev:db` runs PostgreSQL from `node_modules`.
Redis is optional locally (an in-memory store is used without `REDIS_URL`).

Demo accounts (seeded): customer Ada Okafor `08034127790` (with a Lekki address), provider Emeka Nwosu `08125560193` (with two live services).
Sign-in codes appear in the API log while `SMS_PROVIDER=console` / `MAIL_PROVIDER=console`.
Customers can sign up with an email instead of a phone. Only an email proved by a code signs anyone in;
an email typed at checkout (for the Paystack receipt) is never used to sign in.

## Test

```bash
npm test          # starts a throwaway PostgreSQL, applies the migrations, runs every test
npm run typecheck
```

## Endpoints (milestones 1–4)

| Method | Path | Who | Notes |
| --- | --- | --- | --- |
| POST | `/v1/auth/otp/request` | anyone | `{ phone \| email, role }` → 202. Code by SMS or email |
| POST | `/v1/auth/otp/verify` | anyone | `{ phone \| email, role, code, name? }` → access token + refresh cookie. A new email account is verified by the code |
| POST | `/v1/auth/refresh?role=customer\|provider` | cookie | header `X-Requested-With: alihome`; rotates the cookie. One cookie per app (`ah_rt`, `ah_rt_p`) |
| POST | `/v1/auth/logout?role=…` | cookie | same header |
| GET | `/v1/me` | signed in | |
| GET | `/v1/threads` | customer, provider | with unread counts and last message |
| POST | `/v1/threads` | customer | `{ providerId }` → opens or returns the conversation |
| GET | `/v1/threads/:id/messages` | participant | `?before=ISO&limit=50` |
| POST | `/v1/threads/:id/messages` | participant | `{ text, clientId? }` |
| POST | `/v1/threads/:id/read` | participant | |
| GET | `/v1/catalog/categories` | anyone | cached |
| GET | `/v1/catalog/listings`, `/v1/catalog/listings/:slug` | anyone | live services only; cached |
| GET, POST | `/v1/me/addresses` | customer | POST creates, or updates with `id`; returns the list |
| DELETE | `/v1/me/addresses/:id` | customer | |
| GET | `/v1/bookings?tab=active\|completed\|cancelled&before=ISO` | customer, provider | own bookings only |
| GET | `/v1/bookings/:id` | participant | 404 for anyone else |
| POST | `/v1/bookings` | customer | `{ listingSlug, description, photos, addressId, date }` → requested; posts the request in the chat |
| POST | `/v1/bookings/:id/quotation` | provider | `{ amount, date, notes, validHours: 24\|48\|168 }` → quoted |
| POST | `/v1/bookings/:id/quotation/respond` | customer | `{ accept }` → awaiting_payment or declined; 410 if expired |
| POST | `/v1/bookings/:id/decline` | provider | new requests only |
| POST | `/v1/bookings/:id/cancel` | customer | `{ reason }`; before the job starts. A paid booking is refunded in full |
| POST | `/v1/payments/initialize` | customer | `{ bookingId, channel: card\|transfer\|ussd, email? }` → the payment page as `authorizationUrl`, `reference`. Amount from the quotation |
| GET | `/v1/payments/verify/:reference` | customer | after the payment page returns (`?tx=` Flutterwave's id, optional); same result as the webhook |
| POST | `/v1/webhooks/paystack` | Paystack | signed (HMAC-SHA512); `charge.success` → scheduled, money held. 404 unless `PAYMENT_PROVIDER=paystack` |
| POST | `/v1/webhooks/flutterwave` | Flutterwave | carries the secret hash (`verif-hash`); `charge.completed` is read again from Flutterwave → scheduled, money held. 404 unless `PAYMENT_PROVIDER=flutterwave` |
| POST | `/v1/bookings/:id/start` | provider | scheduled → in_progress |
| POST | `/v1/bookings/:id/done` | provider | starts the 3-day clock (`autoReleaseAt`) |
| POST | `/v1/bookings/:id/confirm` | customer | → completed; 10% commission, 90% to the provider's wallet |
| POST | `/v1/bookings/:id/remind-payment` | provider | asks to pay or to confirm; once a day (429) |
| GET | `/v1/provider/wallet` | provider | `available`, `pending` (withdrawals), `held`, `monthEarned`, `transactions` |
| GET | `/v1/payments/banks` | provider | Nigerian banks (cached) |
| GET, POST | `/v1/provider/banks` | provider | POST `{ bankCode, accountNumber }`; the holder name comes from the bank |
| DELETE | `/v1/provider/banks/:id` | provider | not while a withdrawal to it is pending |
| POST | `/v1/provider/withdrawals` | provider | `{ amount ≥ 5000, bankId }` → pending until the admin pays it (milestone 5) |
| POST | `/v1/complaints` | customer | `{ bookingId, reason, details, photos, want? }`; with `want` (fix\|partial\|full) on a paid job in progress it opens a dispute and the money stays held |
| GET | `/v1/complaints` | customer, provider | customers: their complaints; providers: disputes on their jobs |
| POST | `/v1/complaints/:id/response` | provider | `{ text, photos }`; once, before the decision |
| POST | `/v1/bookings/:id/review` | customer | `{ stars 1–5, tags, text, photos }`; completed jobs, once; updates the rating |
| GET | `/v1/catalog/listings/:slug/reviews` | anyone | visible reviews, reviewer shown as "Ada O." |
| GET | `/v1/notifications` | customer, provider | `items`, `unread`, `next`; new ones also arrive live as `notification:new` |
| POST | `/v1/notifications/:id/read`, `/v1/notifications/read-all` | customer, provider | |
| GET | `/health`, `/ready` | load balancer | |

Socket.IO at path `/realtime`, `auth: { token }`. Client events: `message:send`, `typing`, `thread:read`
(each with an acknowledgement). Server events: `message:new`, `typing`, `thread:read`, `booking:updated`, `notification:new`, `auth:expired`.

Held money is released 3 days after the provider marks the job done unless the customer confirms or disputes first
(background sweep, once a minute). A disputed job is never released automatically: the admin decides
(release, fix, partial or full refund; the decision route arrives with the admin desk in milestone 5). Refunds are queued and sent to the payment provider, retried if it refuses.

### Payment provider

`PAYMENT_PROVIDER` chooses Paystack (default) or Flutterwave; everything provider-specific is in `src/modules/payments/paystack.ts` and `flutterwave.ts`, behind `gateway.ts`. Flutterwave (v3 API):

- `FLUTTERWAVE_SECRET_KEY` (`FLWSECK_TEST-…-X` on staging, `FLWSECK-…-X` in production) and `FLUTTERWAVE_WEBHOOK_HASH` (the "secret hash" typed into the dashboard under Settings, Webhooks, with the URL `/v1/webhooks/flutterwave`; switch on the webhook for refunds too).
- Amounts go to Flutterwave in naira. The customer returns to `FLUTTERWAVE_REDIRECT_URL` (default `SITE_URL/checkout`) with `status`, `tx_ref` and `transaction_id`.
- Refunds go by Flutterwave's own transaction id (`payments.gateway_tx`, saved when the charge is paid). A full refund is sent without an amount; a partial refund needs "Allow partial refunds" switched on in the dashboard, and comes out of the available balance.
- Flutterwave's documentation doesn't say that a second refund request is refused, so a refund whose outcome is unknown (timeout, a server that died mid-call) is never sent again by itself: it waits on the admin desk under stuck refunds.
- Card refunds don't work in Flutterwave's test mode; the tests use a local stand-in (`test/fake-flutterwave.ts`).

Invalid status changes answer `409`. Photos must be URLs under `UPLOAD_PUBLIC_BASE` (pre-signed uploads arrive with the storage account); until it is set, requests are sent without photos.

## Deploy

Docker on a VPS (API + PostgreSQL + Redis + HTTPS): see [deploy/README.md](../deploy/README.md).
Production values and the staging/production switch (`APP_ENV`) are explained there.
