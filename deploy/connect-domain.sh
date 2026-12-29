#!/bin/sh
# Puts the website's own domain on this VPS once its DNS points here. Usage: ./connect-domain.sh [hours to wait, default 1]
# Waits until both names resolve to this server, then sets WEB_SITE and WEB_APEX in .env and restarts Caddy, which gets
# the certificates. Until then nothing changes: asking for certificates too early would only be refused.
set -eu
cd "$(dirname "$0")"
SITE=www.alihome.ng
APEX=alihome.ng
IP=$(curl -4 -fsS --max-time 10 https://api.ipify.org)
end=$(( $(date +%s) + ${1:-1} * 3600 ))
# Asked of a public resolver, the way the certificate authority sees it; every answer must be this server.
here() { [ "$(curl -fsS --max-time 10 -H 'accept: application/dns-json' "https://1.1.1.1/dns-query?name=$1&type=A" | grep -oE '"data":"[0-9.]+"' | sort -u)" = "\"data\":\"$IP\"" ]; }
until here "$SITE" && here "$APEX"; do
  [ "$(date +%s)" -lt "$end" ] || { echo "$(date -u +%FT%TZ) DNS does not point here yet ($IP). Nothing changed."; exit 1; }
  sleep 20
done
cp .env ".env.before-domain-$(date +%Y%m%d%H%M)"
grep -vE '^(WEB_SITE|WEB_APEX)=' .env > .env.new && printf 'WEB_SITE=%s\nWEB_APEX=%s\n' "$SITE" "$APEX" >> .env.new
chmod 600 .env.new .env.before-domain-* && mv .env.new .env
docker compose up -d --no-deps caddy
for i in $(seq 1 40); do
  if curl -fsS --max-time 5 --resolve "$SITE:443:127.0.0.1" -o /dev/null "https://$SITE/robots.txt"; then echo "$(date -u +%FT%TZ) $SITE is served from this VPS with HTTPS."; exit 0; fi
  sleep 3
done
echo "$(date -u +%FT%TZ) No certificate yet: docker compose logs caddy"; exit 1
