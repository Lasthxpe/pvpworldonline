#!/usr/bin/env bash
source "$(dirname "$0")/common.sh"
source "$CONTROL/backup-storage.sh"
if [[ "${PVP_DEPLOY_LOCK_HELD:-0}" != 1 ]]; then lock_deploy; fi
exec 8>"$PVP_ROOT/state/backup.lock"; flock -n 8 || die 'Backup already running'
backup_storage_check
bytes="$(dc exec -T db psql -U mapwars -d mapwars -Atc 'SELECT pg_database_size(current_database())' | tr -d '\r\n')"
backup_space_check "$bytes"
mkdir -p "$BACKUP_DIR"; chmod 700 "$BACKUP_DIR"
label="${1:-scheduled}"
[[ "$label" =~ ^[a-z-]+$ ]] || die 'Invalid backup label'
target="$BACKUP_DIR/pvp-$(date -u +%Y%m%dT%H%M%SZ)-$label"
[[ ! -e "$target.tar.age" && ! -e "$target.tar.age.sha256" ]] || die 'Backup name already exists; retry next second'
stage="$(mktemp -d "$BACKUP_DIR/.working-XXXXXX")"
cleanup() {
 rm -f "$stage/database.dump" "$stage/runtime.env" "$stage/tunnel-token" "$stage/us-building-v2-plan.json" "$stage/archive.tar" "$stage/manifest.txt" "$stage/backup.tar.age" "$stage/backup.sha256"
 rmdir "$stage" 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
dc exec -T db pg_dump -U mapwars -d mapwars -Fc > "$stage/database.dump"
[[ -s "$stage/database.dump" ]] || die 'Empty PostgreSQL dump'
dc exec -T db pg_restore --list < "$stage/database.dump" > /dev/null
cp "$RUNTIME" "$stage/runtime.env"
files=(database.dump runtime.env)
for optional in tunnel-token repairs/us-building-v2-plan.json; do
 if [[ -f "$PVP_ROOT/config/$optional" ]]; then
  cp "$PVP_ROOT/config/$optional" "$stage/$(basename "$optional")"
  files+=("$(basename "$optional")")
 fi
done
{ echo "UTC=$(date -u +%FT%TZ)"; echo "RELEASE=$RELEASE"; (cd "$stage"; sha256sum "${files[@]}"); } > "$stage/manifest.txt"
files+=(manifest.txt)
tar -cf "$stage/archive.tar" -C "$stage" "${files[@]}"
age -r "$AGE_RECIPIENT" -o "$stage/backup.tar.age" "$stage/archive.tar"
[[ -s "$stage/backup.tar.age" ]] || die 'Empty encrypted backup'
hash="$(sha256sum "$stage/backup.tar.age" | cut -d ' ' -f1)"
printf '%s  %s\n' "$hash" "$(basename "$target.tar.age")" > "$stage/backup.sha256"
# A checksum sidecar is the completion marker. Copy only completed pairs.
mv "$stage/backup.tar.age" "$target.tar.age"
mv "$stage/backup.sha256" "$target.tar.age.sha256"
(cd "$BACKUP_DIR"; sha256sum --check "$(basename "$target.tar.age.sha256")")
# Retain the acknowledged off-machine recovery point even beyond retention.
ack=''; [[ ! -f "$PVP_ROOT/state/offsite-backup.receipt" ]] || read -r ack _ < "$PVP_ROOT/state/offsite-backup.receipt"
while IFS= read -r -d '' old; do
 name="$(basename "$old")"; name="${name%.sha256}"
 [[ "$name" =~ ^pvp-[0-9]{8}T[0-9]{6}Z-[a-z-]+\.tar\.age$ && "$name" != "$ack" ]] || continue
 [[ -f "$BACKUP_DIR/$name" ]] || continue
 rm -f "$BACKUP_DIR/$name.sha256" "$BACKUP_DIR/$name"
done < <(find "$BACKUP_DIR" -maxdepth 1 -type f -name 'pvp-*.tar.age.sha256' -mtime +"${BACKUP_KEEP_DAYS:-30}" -print0)
echo "Backup verified structurally and encrypted (${BACKUP_STORAGE_MODE:-hdd}): $target.tar.age"
if ! (backup_offsite_check); then echo 'WARNING: local backup succeeded, but a fresh verified PC 1 copy is required before cutover/deployment.' >&2; fi
echo 'A full isolated restore is still required periodically; retain an off-machine copy.'
