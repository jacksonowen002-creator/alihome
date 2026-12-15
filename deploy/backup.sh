#!/bin/sh
# Daily backup of PostgreSQL and the uploaded photos, kept 14 days. Install: crontab -e  →  30 2 * * * /opt/alihome/deploy/backup.sh
set -eu
cd "$(dirname "$0")"
mkdir -p backups
f="backups/alihome-$(date +%Y%m%d-%H%M).sql.gz"
docker compose exec -T postgres pg_dump -U alihome --no-owner alihome | gzip > "$f.tmp"
mv "$f.tmp" "$f"
# Photos never change once saved, so one copy of the whole folder a day is enough. Skipped on the first deploy with photos.
if docker compose exec -T api test -d /app/uploads 2>/dev/null; then
  p="backups/photos-$(date +%Y%m%d).tar"
  docker compose exec -T api tar -C /app/uploads -cf - . > "$p.tmp"
  mv "$p.tmp" "$p"
  find backups -name 'photos-*.tar' -mtime +14 -delete
fi
find backups -name 'alihome-*.sql.gz' -mtime +14 -delete
