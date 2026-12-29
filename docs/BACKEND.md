# Alihome backend handoff

> **Status:** the server described here is built and live (see [server/README.md](../server/README.md)). This document was
> written before that work started. The business rules still apply; where the plan differs from the code, the code is right.

The frontend milestone is complete and runs entirely on mock data in the browser. This document
tells the backend team exactly what to build so the frontend can switch over with small, local changes.

## 1. Where things live in the frontend

| File | What it is | What the backend replaces it with |
| --- | --- | --- |
| `src/lib/data/types.ts` | Domain model: Customer, Address, Booking (+ Quotation, events, Payment, Review), Thread, Message, Notification, Complaint, ProviderAccount, ProviderService, WalletTx, ProviderApplication | Database schema and API response shapes. Keep the field names. |
| `src/lib/data/seed.ts` | Realistic Lagos seed data, dates relative to today | Database seed script for staging/demo. |
| `src/lib/data/rules.ts` | Booking state machine, who may trigger each transition, commission (10%), minimums | Server-side validation. The server is the source of truth. |
| `src/lib/store.tsx` | Client store; one action per operation (`requestQuote`, `sendQuotation`, `respondQuote`, `startJob`, `markDone`, `confirmCompletion`, `pay`, `review`, `cancel`, `complain`, `withdraw`, `reviewApplication`, …) | Each action becomes an API call (see section 4). |
| `src/lib/api/contract.ts` | Typed list of every endpoint: method, path, role, request and response, and the store action it replaces | The API to implement. |
| `src/lib/catalog.ts` | Public catalog (listings, providers, categories, areas) used for SEO pages | `GET /services`, `/services/:slug`, `/categories`, `/locations`. |

## 2. Recommended stack

Anything that serves JSON over HTTPS works. A combination that fits the product:

- **API:** Node (NestJS or Express) or Laravel; PostgreSQL; Prisma/TypeORM or Eloquent.
- **Auth:** phone OTP (Termii is the common Nigerian SMS gateway; Twilio as fallback), JWT access token (15 min) and refresh token (30 days). Google sign-in for customers.
- **Payments:** Paystack (initialize, inline popup, webhook, verify). Store amounts as integers in naira.
- **Realtime chat and notifications:** Pusher, Ably or Socket.IO; channels per thread and per user.
- **Files:** S3-compatible storage (Cloudflare R2 or AWS S3) with pre-signed uploads; KYC documents in a private bucket.
- **Push and email:** Firebase Cloud Messaging for the PWA, and Resend, Mailgun or SES for email receipts.

## 3. Business rules the server must enforce

1. **No fixed prices.** Listings have no price; the only amount is the provider's quotation.
2. **Booking state machine** (`rules.ts`):
   `requested → quoted → awaiting_payment → scheduled → in_progress → completed`, plus `disputed` (from in_progress), `cancelled` (customer or admin: any status before in_progress; or a full-refund decision) and `declined` (provider declines a request, or the customer declines a quotation).
   Reject any other transition with `409 Conflict`.
3. **Actors:** the provider sends the quotation, starts the job and marks it done. The customer accepts or declines, pays, cancels, then confirms completion or opens a dispute. The system (Paystack webhook) moves it to scheduled. The admin decides disputes.
4. **Quotation validity:** 24, 48 or 168 hours from `sentAt`. Accepting an expired quotation returns `410`.
5. **Payment amount** always comes from the accepted quotation on the server, never from the client.
6. **Commission** is 10%, deducted when held money is released: `commission = round((amount − refund) × 0.10)`. The provider wallet is credited `amount − refund − commission` with status `credited`. Settling a payment must be atomic and run once.
7. **Withdrawals:** minimum ₦5,000 and no more than the available balance. Status goes from `pending` to `paid` or `rejected`, decided by an admin. Rejected amounts return to the wallet.
8. **Reviews:** only on `completed` bookings, one per booking; they update the provider's rating and count.
9. **Provider onboarding:** application (`draft → submitted`) → admin review → `approved` (profile live) or `rejected` (with a note; the applicant can resubmit). Only approved providers appear in search and can receive requests.
10. **Availability:** providers that are offline (`available=false`) don't receive new requests.
11. **Suspensions and blocks:** a suspended or rejected provider is excluded from search and can't receive requests. A blocked customer can't create requests. Existing bookings continue in both cases. Enforce this on the server.
12. **Refunds after release:** only for released payments, and never more than the customer paid net of earlier refunds.
13. **Admin sign-in is a mock:** the frontend accepts any `@alihome.ng` email. Replace it with real authentication and check the admin role on every admin endpoint.
14. **Payments only through Alihome:** no cash or direct transfers. A booking becomes `scheduled` only after a verified Paystack payment; no provider or admin action may mark it paid. Wording is in `src/lib/policy.ts`.
15. **Payment reminders:** a provider can ask the customer to pay (awaiting_payment) or to confirm (marked done) at most once every 24 hours (`payRemindedAt`).
16. **Off-platform reports:** complaints with the reason "Asked to pay outside Alihome" can be filed on any booking, in any status. The admin sees them as a policy breach and can suspend the provider.
17. **Held payments:** `payment.status` is `held` from the verified payment until it is settled as `released` or `refunded`. A provider can't start a job without a held payment. Held money never counts as available balance.
18. **Cancellation:** cancelling before the job starts refunds the held amount in full through the Paystack refund API, whatever the timing. Alihome covers Paystack's fees on every refund; never deduct them from the customer or the provider. (Client decision, 3 Dec 2026.)
19. **Disputes:** only on `in_progress` bookings with a held payment, one open at a time. The provider may respond once. Admin decisions: `release` and `partial` → completed, `full` → cancelled, `fix` → in_progress with `providerDoneAt` cleared and money still held. The customer can also close it by confirming the job. Off-platform reports don't open a dispute.
20. **Customer never confirms:** a scheduled job releases the payment 3 days after `providerDoneAt` (`AUTO_RELEASE_DAYS`) if the booking is still in_progress and the payment is held. An open dispute stops it; a `fix` decision clears `providerDoneAt`, so the 3 days restart when the job is marked done again. Remind the customer 24 hours before. The admin can release earlier. (Client decision, 3 Dec 2026.)
21. **Open question:** the client is confirming the payment-holding arrangement with Paystack (how long funds may be held, and whether the account needs manual settlement). Don't go live with real payments before that answer.

## 4. Switching the frontend to the API

All screens read state through `useStore()` and change it through `useActions()`. The switch is done in `store.tsx` only:

1. Add `src/lib/api/http.ts`: a `fetch` wrapper with the base URL from `NEXT_PUBLIC_API_URL`, the bearer token and token refresh.
2. On sign-in, load `me`, bookings, threads, notifications and (for providers) the provider account and wallet into the store instead of `createSeed()`.
3. Change each action body from "mutate the draft" to "call the endpoint, then put the returned entity in the store". The endpoint for each action is the `storeAction` field in `contract.ts`. Example:

   ```ts
   respondQuote: async (id, accept) => {
     const booking = await http.post(`/bookings/${id}/quotation/respond`, { accept });
     run((db) => { db.bookings = db.bookings.map((b) => (b.id === id ? booking : b)); });
   }
   ```
4. Subscribe to the realtime channel and push incoming messages and notifications into the store; this replaces `useProviderSimulation`.
5. Replace the simulated payment in `MPayment` and `Checkout` with `initPayment`, then open the Paystack inline popup with the returned access code, then call `verifyPayment`.
6. Delete `seed.ts` usage and the localStorage persistence (keep only the session tokens).

The screens and components don't need to change, because the entity shapes stay the same.

## 5. Notifications to send

| Event | Customer | Provider |
| --- | --- | --- |
| Request created | — | in-app, push, SMS |
| Quotation sent | in-app, push | — |
| Quotation accepted or declined | in-app (confirmation) | in-app, push |
| Payment held, job booked | in-app, email receipt | in-app, push, SMS |
| Dispute opened / provider responded / decided | in-app, email | in-app, email, SMS |
| Job started / marked done | in-app, push | — |
| Provider asks for payment | in-app, push | — |
| Payment released or refunded | in-app, email | in-app, push (wallet credited) |
| New chat message | push (if offline) | push (if offline) |
| Application approved or rejected | — | in-app, email, SMS |
| Withdrawal paid or rejected | — | in-app, email |

## 6. Environment

```
NEXT_PUBLIC_SITE_URL=https://alihome.ng
NEXT_PUBLIC_API_URL=https://api.alihome.ng
NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY=pk_live_xxx
NEXT_PUBLIC_REALTIME_KEY=xxx
```

## 7. Acceptance checklist for the integration

- [ ] Customer: OTP sign-in → request a quote with photos → receives the quotation in chat → accepts → pays with Paystack (test mode, money held) → provider starts and marks done → customer confirms (90% released) → review appears on the provider.
- [ ] Provider: apply with documents → admin approves → receives a request → sends a quotation → wallet credited 90% after the customer confirms → withdrawal requested → admin marks it paid.
- [ ] Dispute: each of the four decisions moves the held money correctly, and a second decision is rejected.
- [ ] Every invalid transition returns 409, and amounts can't be changed by the client.
- [ ] Webhook is idempotent (same Paystack reference processed once).
- [ ] The automated browser tests used for the frontend milestone pass against staging.
