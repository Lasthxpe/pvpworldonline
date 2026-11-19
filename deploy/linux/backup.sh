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
backup_db() { dc exec -T db "$@"; }
source "$CONTROL/backup-archive.sh"
backup_archive "$target" "$RUNTIME"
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
