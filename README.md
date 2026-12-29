# Alihome

Home-services marketplace for Lagos: customer website, provider app and admin desk, with its own server.
Live at https://www.alihome.ng.

| Folder | What it is |
| --- | --- |
| `src/` | The website (Next.js, React): customer pages in `src/app/(site)`, provider in `src/app/provider`, admin in `src/app/admin` |
| `server/` | The API (Node, Fastify, PostgreSQL, Redis, Socket.IO): accounts, chat, bookings, payments, admin. Endpoints and tests in [server/README.md](server/README.md) |
| `deploy/` | Everything that runs the live system: Docker files, HTTPS, backups. Steps in [deploy/README.md](deploy/README.md) |
| `docs/` | [ARCHITECTURE.md](docs/ARCHITECTURE.md) (how the server is built and protected) and [BACKEND.md](docs/BACKEND.md) (business rules) |
| `public/` | Images, icons and the offline page's service worker |

## Settings

- **Live server:** `deploy/.env` on the VPS. `deploy/.env.example` lists every setting with an explanation.
- **Local server:** copy `server/.env.example` to `server/.env`.
- **Local website:** copy `.env.example` to `.env.local`.

Never commit a filled-in `.env` file: it holds the payment, email and database keys.

## Run it on your computer

Needs Node 22.

```bash
# terminal 1: a local database
cd server && npm install && npm run dev:db
# terminal 2: the API on http://127.0.0.1:4000 (fill JWT_SECRET and HASH_PEPPER in server/.env first)
cd server && npm run dev
# terminal 3: the website on http://127.0.0.1:4317
npm install && npm run dev
```

With `NEXT_PUBLIC_API_MODE=live` the website uses the API. Without it, the screens run on built-in sample data
in the browser and need no server; `/demo` then links to every screen.

## Checks

```bash
npm run lint && npx tsc --noEmit                 # website
cd server && npm run typecheck && npm test       # server; starts its own temporary database
```

## Update the live site

Follow "Deploy" in [deploy/README.md](deploy/README.md), and take a backup first (`deploy/backup.sh`).

## Payment policy

Every job is paid through Alihome, never in cash. The wording on the site is in `src/lib/policy.ts`.

- **Held payments:** the customer pays when accepting the quotation. Alihome holds the money until the customer confirms the job, then keeps 10% and releases 90% to the provider's wallet.
- **Cancellation:** cancelling before the job starts refunds held money in full.
- **Disputes:** while the money is held, an unhappy customer can open a dispute. The provider responds once. The admin decides: release, return to fix, partial refund or full refund.
- **No response:** if the customer neither confirms nor disputes, the payment is released automatically 3 days after the provider marks the job done. The admin can release it earlier.

The payment provider is Flutterwave (`PAYMENT_PROVIDER`); Paystack is also built in.

## Offline page

`public/sw.js` runs in production builds only. It shows `/offline` when a page can't load and caches static files.
Raise `VERSION` in that file when replacing an image under the same name.
