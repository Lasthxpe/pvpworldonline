#!/bin/sh
set -eu
umask 077
# The only pruned directory is the explicit /backups mount. Never prune a failed
# backup's predecessor. Keep 30 complete daily copies and delete by actual age.
while :; do
  target="/backups/daily-$(date -u +%Y%m%dT%H%M%SZ).dump"
  if pg_dump -Fc > "$target.tmp"; then
    mv "$target.tmp" "$target"
    find /backups -maxdepth 1 -type f -name '*.dump' -mtime +30 -delete
    echo "Daily backup complete"
  else
    rm -f "$target.tmp"
    echo "Daily backup failed; previous backups retained" >&2
  fi
  sleep 86400
done
