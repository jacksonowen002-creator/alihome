# Deploying Alihome to a VPS

One VPS runs the website, the API, PostgreSQL and Redis in Docker, with Caddy serving HTTPS. Caddy sends `/v1` and
`/realtime` to the API and everything else to the website. The website can also run on Vercel, which forwards the same paths here.
Design notes: [docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md).

## Once per server

Ubuntu 22.04/24.04, at least 2 GB RAM. As root (or with sudo):

```bash
curl -fsSL https://get.docker.com | sh                # Docker Engine + compose plugin
ufw allow OpenSSH && ufw allow 80,443/tcp && ufw allow 443/udp && ufw --force enable
git clone https://github.com/hasib1010/alihome.git /opt/alihome
cd /opt/alihome/deploy
cp .env.example .env && chmod 600 .env && nano .env   # fill every value; secrets with: openssl rand -hex 32
```

Point the DNS A record of `API_DOMAIN` at the server first (not needed for `*.sslip.io` names).

## Deploy (first time and every update)

```bash
cd /opt/alihome && git pull && cd deploy
docker compose up -d --build                    # migrations run automatically when the API starts
docker compose exec api node dist/db/seed.js    # staging only, once: demo accounts and categories
curl -s https://$API_DOMAIN/ready               # {"ok":true}
```

Only the website changed: `docker compose build web && docker compose up -d --no-deps web`.

## The website's domain

In the domain's DNS set two A records to the VPS address: `@` and `www` (remove the old CNAME for `www`; leave the MX and
TXT records, they are for email). Then run `./connect-domain.sh`: it waits for the DNS, switches the domain on and checks HTTPS.
Before that, the website can be opened at `https://$API_DOMAIN`.

Logs: `docker compose logs -f api` (sign-in codes appear here while `SMS_PROVIDER=console`).

## Backups

```bash
crontab -e      # add: 30 2 * * * /opt/alihome/deploy/backup.sh
```

Database dumps and the uploaded photos go to `deploy/backups/` and are kept 14 days. Copy them off the server too (Hostinger snapshots, or
rclone to cloud storage). Restore: `gunzip -c FILE | docker compose exec -T postgres psql -U alihome alihome`.
Photos: `docker compose exec -T api tar -C /app/uploads -xf - < backups/photos-DATE.tar`.

## Without a domain (IP and port)

In `.env`: `API_BIND=0.0.0.0`, `API_PORT=<free port>`, `TRUST_PROXY=0`, `COMPOSE_PROFILES=` (empty), and
`ufw allow <port>/tcp`. The API is then at `http://<VPS-IP>:<port>`. This is plain HTTP, so use it only for
testing: a site served over HTTPS can't call it, and the sign-in cookie needs HTTPS. Add a domain for the demo.

## If the VPS already runs nginx on ports 80/443

Set `COMPOSE_PROFILES=` (empty) in `.env` so Caddy doesn't start, and add a site to nginx:

```nginx
server {
    server_name api.example.com;
    client_max_body_size 12m;                   # photos and provider documents
    location / {
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;     # WebSockets (chat)
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;  # replace, don't append: rate limits use it
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }
}
```

Then `certbot --nginx -d api.example.com`.

## Security on this setup

- PostgreSQL and Redis sit on an internal Docker network with no published ports; Redis has a password.
- The API listens on 127.0.0.1 only; the public reaches it through Caddy/nginx over HTTPS.
- The API container runs as a non-root user, read-only filesystem, no Linux capabilities.
- `APP_ENV=staging` allows codes in the log and demo numbers; with `APP_ENV=production` the API refuses
  both and requires Termii.
- Use SSH keys, disable password login (`PasswordAuthentication no` in `/etc/ssh/sshd_config`).

## Moving to production

Set `APP_ENV=production`, `SMS_PROVIDER=termii` with the Termii key, remove `DEMO_*`, and when the site
moves to `alihome.ng`: `API_DOMAIN=api.alihome.ng`, `CORS_ORIGINS=https://alihome.ng`,
`COOKIE_SAMESITE=lax`, `COOKIE_DOMAIN=.alihome.ng`. Do not run the seed on production.
