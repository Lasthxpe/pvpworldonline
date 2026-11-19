#!/usr/bin/env bash
source "$(dirname "$0")/common.sh"
[[ -n "${BACKUP_MOUNT:-}" && -n "${BACKUP_UUID:-}" && -n "${BACKUP_DIR:-}" ]] || die 'Configure HDD mount, UUID and backup directory'
if [[ "${PVP_DEPLOY_LOCK_HELD:-0}" != 1 ]]; then lock_deploy; fi
exec 8>"$PVP_ROOT/state/backup.lock"; flock -n 8 || die 'Backup already running'
[[ "${BACKUP_MOUNT:-}" = /* && "${BACKUP_DIR:-}" = "$BACKUP_MOUNT/"* ]] || die 'Invalid backup path'
[[ "$(realpath -m "$BACKUP_DIR")" = "$(realpath -m "$BACKUP_MOUNT")/"* ]] || die 'Backup path escapes HDD mount'
mountpoint -q "$BACKUP_MOUNT" || die 'HDD not mounted; refusing SSD fallback'
[[ "$(findmnt -nro UUID --target "$BACKUP_MOUNT")" = "$BACKUP_UUID" ]] || die 'Wrong HDD UUID'
[[ "$(findmnt -nro SOURCE --target "$BACKUP_MOUNT")" != "$(findmnt -nro SOURCE --target /var/lib/docker)" ]] || die 'Backup must be on a different filesystem from Docker'
[[ "${AGE_RECIPIENT:-}" = age1* ]] || die 'Configure off-machine age public recipient'
mkdir -p "$BACKUP_DIR"; chmod 700 "$BACKUP_DIR"
bytes="$(dc exec -T db psql -U mapwars -d mapwars -Atc 'SELECT pg_database_size(current_database())' | tr -d '\r\n')"
free="$(df --output=avail -B1 "$BACKUP_DIR" | tail -1 | tr -d ' ')"
(( free > bytes * 4 + 1073741824 )) || die 'Insufficient backup disk space'
[[ "${BACKUP_KEEP_DAYS:-30}" =~ ^[0-9]+$ ]] || die 'Invalid retention'
target="$BACKUP_DIR/pvp-$(date -u +%Y%m%dT%H%M%SZ)-${1:-scheduled}"
[[ "$target" != *..* && "${1:-scheduled}" =~ ^[a-z-]+$ ]] || die 'Invalid backup label'
stage="$(mktemp -d "$BACKUP_DIR/.working-XXXXXX")"
trap 'rm -f "$stage/database.dump" "$stage/runtime.env" "$stage/tunnel-token" "$stage/us-building-v2-plan.json" "$stage/archive.tar" "$stage/manifest.txt"; rmdir "$stage" 2>/dev/null || true' EXIT
dc exec -T db pg_dump -U mapwars -d mapwars -Fc > "$stage/database.dump"
dc exec -T db pg_restore --list < "$stage/database.dump" > /dev/null
cp "$RUNTIME" "$stage/runtime.env"
[[ ! -f "$PVP_ROOT/config/tunnel-token" ]] || cp "$PVP_ROOT/config/tunnel-token" "$stage/tunnel-token"
[[ ! -f "$PVP_ROOT/config/repairs/us-building-v2-plan.json" ]] || cp "$PVP_ROOT/config/repairs/us-building-v2-plan.json" "$stage/us-building-v2-plan.json"
{ echo "UTC=$(date -u +%FT%TZ)"; echo "RELEASE=$RELEASE"; (cd "$stage"; sha256sum database.dump); } > "$stage/manifest.txt"
files=(database.dump runtime.env manifest.txt)
[[ ! -f "$stage/tunnel-token" ]] || files+=(tunnel-token)
[[ ! -f "$stage/us-building-v2-plan.json" ]] || files+=(us-building-v2-plan.json)
tar -cf "$stage/archive.tar" -C "$stage" "${files[@]}"
age -r "$AGE_RECIPIENT" -o "$target.tar.age.partial" "$stage/archive.tar"
mv "$target.tar.age.partial" "$target.tar.age"
(cd "$BACKUP_DIR"; sha256sum "$(basename "$target.tar.age")" > "$(basename "$target.tar.age").sha256")
# Only our exact timestamped encrypted backups. Never prune on failed creation.
find "$BACKUP_DIR" -maxdepth 1 -type f -name 'pvp-????????T??????Z-*.tar.age*' -mtime +"$BACKUP_KEEP_DAYS" -print -delete
echo "Backup verified structurally and encrypted: $target.tar.age"
echo 'A full isolated restore is still required periodically; retain an off-machine copy.'
