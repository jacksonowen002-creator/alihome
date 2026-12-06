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

Demo accounts (seeded): customer Ada Okafor `08034127790`, provider Emeka Nwosu `08125560193`.
Sign-in codes appear in the API log while `SMS_PROVIDER=console`.

## Test

```bash
npm test          # starts a throwaway PostgreSQL, applies the migrations, runs every test
npm run typecheck
```

## Endpoints (milestone 1)

| Method | Path | Who | Notes |
| --- | --- | --- | --- |
| POST | `/v1/auth/otp/request` | anyone | `{ phone, role }` → 202 |
| POST | `/v1/auth/otp/verify` | anyone | `{ phone, role, code, name? }` → access token + refresh cookie |
| POST | `/v1/auth/refresh` | cookie | header `X-Requested-With: alihome`; rotates the cookie |
| POST | `/v1/auth/logout` | cookie | same header |
| GET | `/v1/me` | signed in | |
| GET | `/v1/threads` | customer, provider | with unread counts and last message |
| POST | `/v1/threads` | customer | `{ providerId }` → opens or returns the conversation |
| GET | `/v1/threads/:id/messages` | participant | `?before=ISO&limit=50` |
| POST | `/v1/threads/:id/messages` | participant | `{ text, clientId? }` |
| POST | `/v1/threads/:id/read` | participant | |
| GET | `/v1/catalog/categories` | anyone | cached |
| GET | `/health`, `/ready` | load balancer | |

Socket.IO at path `/realtime`, `auth: { token }`. Client events: `message:send`, `typing`, `thread:read`
(each with an acknowledgement). Server events: `message:new`, `typing`, `thread:read`, `auth:expired`.

## Deploy

1. Create PostgreSQL and Redis, set the variables from `.env.example` (production values), `NODE_ENV=production`,
   `SMS_PROVIDER=termii`, `TRUST_PROXY=1`, `COOKIE_DOMAIN=.alihome.ng`, `CORS_ORIGINS=https://alihome.ng`.
2. `npm ci && npm run build && npm run migrate && npm start` (or the same in a container).
3. Point `api.alihome.ng` at it, with WebSocket support enabled on the load balancer.
