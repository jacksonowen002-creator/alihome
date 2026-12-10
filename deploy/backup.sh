#!/bin/sh
# Daily PostgreSQL backup, kept 14 days. Install: crontab -e  →  30 2 * * * /opt/alihome/deploy/backup.sh
set -eu
cd "$(dirname "$0")"
mkdir -p backups
f="backups/alihome-$(date +%Y%m%d-%H%M).sql.gz"
docker compose exec -T postgres pg_dump -U alihome --no-owner alihome | gzip > "$f.tmp"
mv "$f.tmp" "$f"
find backups -name 'alihome-*.sql.gz' -mtime +14 -delete
