# Alihome — frontend

Home-services marketplace for Lagos: customer web, provider web and admin desk, built from the
**Alihome – UI/UX Design (Phase 1)** Figma file. Every frame is 1440 wide; screens are React components
that reuse the frame's exact values (`src/styles/design.css`), so they match the design pixel for pixel.

The backend is not built yet. State lives in the browser (`src/lib/store.tsx`, persisted to
`localStorage`) and a small simulation stands in for the provider and realtime updates, so the
whole flow works end to end. Every store action is the place an API call goes later.

## Mobile PWA (390 × 844)

The same URLs serve the mobile designs on phones (customer C01–C16, provider P01–P07). The server
picks the layout from the user agent and the browser follows the viewport (below 900px = mobile).

| Route | Customer screen | | Route | Provider screen |
| --- | --- | --- | --- | --- |
| `/onboarding` | C01 Onboarding | | `/provider/join` | P01 Become a provider |
| `/welcome` | C02 Log in | | `/provider/verification` | P02 Verification |
| `/location` | C03 Location | | `/provider` | P03 Home |
| `/` | C04 Home | | `/provider/services/new` | P04 Add a service |
| `/services` | C05 List + filters sheet | | `/provider/requests?id=` | P05 Job request + quotation |
| `/services/[slug]` | C06 Detail | | `/provider/jobs` | P06 My jobs |
| `/quote` | C07 Request a quote | | `/provider/payouts` | P07 Wallet |
| `/messages`, `?with=` | Chat list, C08 Chat | | `/provider/services` | Services tab |
| `/bookings/[id]/quotation` | C09 Quotation | | `/provider/messages` | Chat tab |
| `/bookings` | C10 My bookings | | `/provider/profile` | Profile tab |
| `/bookings/[id]` | C11 Booking tracker | | `/provider/notifications` | Notifications |
| `/checkout?booking=` | C12 Payment | | | |
| `/bookings/[id]/review` | C13 Rate | | | |
| `/help` | C14 Cancel / complaint | | | |
| `/notifications` | C15 Notifications | | | |
| `/account` | C16 Profile | | | |

## Mock data

`src/lib/data/types.ts` defines the domain model (customers, addresses, bookings with quotation,
timeline, payment and review, threads and messages, notifications, complaints, provider account with
services, documents, banks and wallet). `src/lib/data/seed.ts` generates a realistic Lagos dataset
relative to today, and `src/lib/store.tsx` holds it in the browser with one action per operation
(request quote, send quotation, accept, pay, start job, mark done, confirm, dispute, review, cancel,
withdraw…). Customer Ada Okafor and provider Emeka Nwosu share it, so a quotation Emeka sends appears
in Ada's chat, and when Ada confirms a job Emeka's wallet is credited (90%). Other providers reply automatically
a few seconds after a new request. Profile → "Reset demo data" restores the seed.

## Client demo

Open **`/demo`** for the presentation hub: links to every screen (customer, provider, admin), five
step-by-step demo scripts, and buttons to sign in as Ada, log in to the provider app, or reset the
sample data. It isn't linked from the product and is excluded from search engines.

## Providers

- **`/become-a-provider`** is the public page for cleaners (benefits, how it works, earnings
  calculator, requirements, stories, FAQ with FAQ JSON-LD). "Become a provider" in the nav and footer
  points here, not to the dashboard.
- **`/provider/join`** is the application (about you → areas and documents → submit). It is saved
  as a draft as you go.
- **`/provider/verification`** shows the review status. Admin → Providers lists the application as
  pending; approving it turns it into the live provider account and opens the dashboard.
- **`/provider/login`** is the phone and code login. Every other `/provider/*` page requires it.

## Backend (in progress)

The API lives in `server/` (Node, Fastify, PostgreSQL, Socket.IO). Milestone 1, accounts and real-time
chat, is built and tested; see `server/README.md` to run it and `docs/ARCHITECTURE.md` for the design,
security, rate limits, caching and the delivery plan. The frontend still runs on mock data until each
milestone is switched over.

## Backend handoff

`docs/BACKEND.md` covers the stack, business rules, notifications and the step-by-step switch from
mock data to the API. `src/lib/api/contract.ts` types every endpoint and names the store action
it replaces, and `src/lib/data/rules.ts` holds the booking state machine the server must enforce.

## Run

```bash
npm install
npm run dev     # http://127.0.0.1:4317
npm run lint
npm run build && npm start
```

Copy `.env.example` to `.env.local` and set `NEXT_PUBLIC_SITE_URL` to the real domain before
deploying. It drives canonical URLs, Open Graph, `sitemap.xml` and JSON-LD.

## Routes

Customer web (`src/app/(site)`):

| Route | Frame | What works |
| --- | --- | --- |
| `/` | 01 Landing | Hero carousel, categories, offers, popular services, providers, how it works |
| `/location` | 03 Location | Landing with the location picker open (also opens from the nav chip) |
| `/welcome` | 02 Log in | Phone or email, validation, 6-digit code step, return to `?next=` |
| `/services` | 04 Listing | Filters (type, areas, rating, availability), sort, search `?q=`, saved hearts. Filters live in the URL |
| `/services/[slug]` | 05 Detail | Six static pages, photo lightbox, reviews, quote / chat / call |
| `/quote` | 06 Request a quote | Description, photo upload + drag and drop, address picker, date and time |
| `/messages` | 07 Chat | Threads, send text and photos, official quotation with accept / decline |
| `/bookings` | 08 Bookings | Tabs, live progress tracker, confirm completion, cancel, rate |
| `/checkout` | 09 Payment | Paystack channel choice, processing, receipt |
| `/account` | 10 Account | Edit profile, add / edit / remove / default addresses, notification toggles |

Provider web (`src/app/provider`): `/provider` dashboard (decline requests, availability days),
`/provider/services` add a service with live preview (no price field), `/provider/requests?id=` job
request and quotation with the 10% / 90% split, `/provider/payouts` wallet, filters, CSV statement
and withdrawal requests.

Admin (`src/app/admin`): dashboard with a week / month / year chart, providers (verify, reject,
suspend, reactivate), bookings and quotations, payments and withdrawal approvals, locations /
categories / banners (toggles, add, upload), complaints (status, notes, refunds) and review
moderation. `/admin/customers` is an extra screen in the same style. The top search filters tables.

## SEO

Server-rendered pages with per-page titles, descriptions, canonicals, Open Graph and Twitter cards;
`sitemap.xml`, `robots.txt` (private areas disallowed) and a web manifest; JSON-LD for Organization,
WebSite search, ItemList, BreadcrumbList and Service with AggregateRating and Reviews; one `h1` per
page; alt text on every image; images through `next/image` (AVIF / WebP, lazy by default).

## Notes

- Desktop frames are 1440 wide and scale down on smaller desktop windows. Admin is desktop only.
- Signed-in customer: Ada Okafor. Provider: Emeka Nwosu (Sparkle Pro Cleaning). Admin: Ernest.
- `public/photos` is the earlier photo pack and is not referenced by any screen.

## Payment policy

Every job is paid through Alihome (Paystack), never in cash. The wording lives in `src/lib/policy.ts`.

- A security warning sits at the top of every customer-provider chat, for both parties.
- **Held payments:** the customer pays when accepting the quotation. Alihome holds the money until the customer confirms the job, then keeps 10% and releases 90% to the provider's wallet.
- **Cancellation:** cancelling before the job starts refunds held money in full.
- **Disputes:** while the money is held, an unhappy customer can open a dispute (`/help?booking=`) and say what would make it right. The provider responds once. The admin decides in Complaints: release, return to fix, partial refund or full refund.
- **No response:** if the customer neither confirms nor disputes, the payment is released automatically 3 days after the provider marks the job done (`AUTO_RELEASE_DAYS`). The admin can release it earlier from Bookings.
- The provider can send one reminder per 24 hours: "Ask for payment" before the job is booked, "Ask to confirm" after it is done.
- "Report" opens `/help?reason=off-platform`. The admin sees the complaint marked "Policy breach" with a link to the provider.

## CAC registration

The trust strip sits under the home banner on web and mobile. Fill in `src/lib/company.ts` (RC number, certificate
image, optional CAC logo) before launch; until then it says the number and certificate are coming soon.

## Admin desk

Sign in at `/admin/login` with any `@alihome.ng` email and a password of 6+ characters (mock only). Don't use a
common password such as `123456` in a live demo: Chrome opens a blocking "found in a data breach" dialog.

Admin works on the same data as the customer and provider apps, so changes show there straight away:

| Admin action | Effect |
| --- | --- |
| Suspend or reject a provider | Listings leave Services; the detail page shows a notice and quote requests stop |
| Block a customer | They can't send new quote requests; existing bookings continue |
| Turn states, areas or categories on/off | Location pickers, quote forms and home categories (`src/lib/live.ts`) |
| Edit, pause or upload banners | Home carousel on web and mobile |
| Hide a review | Leaves the service page |
| Decide a dispute | Moves the held money; the customer and the provider are notified |
| Record a refund / resolve a complaint | Only for released payments, up to the amount paid; the customer is notified |

## Offline (PWA)

`public/sw.js` is registered in production builds only. It shows `/offline` when a page can't load and caches
static assets. Bump `VERSION` in that file when replacing images under the same name.
