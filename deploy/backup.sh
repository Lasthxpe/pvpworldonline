#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p backups
target="backups/mapwars-$(date -u +%Y%m%dT%H%M%SZ).dump"
docker compose exec -T db pg_dump -U mapwars -d mapwars -Fc > "$target.tmp"
mv "$target.tmp" "$target"
echo "$target"
