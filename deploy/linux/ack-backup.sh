#!/usr/bin/env bash
# PC 1 calls only after ciphertext, decryption and all manifest hashes pass.
source "$(dirname "$0")/common.sh"
source "$CONTROL/backup-storage.sh"
exec 8>"$PVP_ROOT/state/backup.lock"; flock -n 8 || die 'Backup running; retry acknowledgement later'
backup_storage_check
name="${1:-}"; hash="${2:-}"
[[ "$name" =~ ^pvp-[0-9]{8}T[0-9]{6}Z-[a-z-]+\.tar\.age$ && "$hash" =~ ^[0-9a-f]{64}$ ]] || die 'Invalid acknowledgement'
receipt="$PVP_ROOT/state/offsite-backup.receipt"
if [[ "${3:-}" = --rehearsal && $# = 3 ]]; then
 [[ "${BACKUP_STORAGE_MODE:-}" = ssd-staging ]] || die 'Rehearsal acknowledgement requires explicit SSD staging'
 [[ "$name" = *-rehearsal.tar.age && ! -L "$BACKUP_DIR/rehearsals" && "$(realpath -e "$BACKUP_DIR/rehearsals")" = "$(realpath -e "$BACKUP_DIR")/rehearsals" ]] || die 'Invalid rehearsal acknowledgement'
 BACKUP_DIR="$BACKUP_DIR/rehearsals"
 receipt="$PVP_ROOT/state/rehearsal-offsite-backup.receipt"
else
 [[ $# = 2 && "$name" != *-rehearsal.tar.age ]] || die 'Rehearsal must never count as production backup'
fi
[[ -f "$BACKUP_DIR/$name.sha256" && ! -L "$BACKUP_DIR/$name.sha256" && -f "$BACKUP_DIR/$name" && ! -L "$BACKUP_DIR/$name" ]] || die 'Missing completed backup'
[[ "$(sha256sum "$BACKUP_DIR/$name" | cut -d ' ' -f1)" = "$hash" ]] || die 'Remote hash mismatch'
printf '%s %s %s\n' "$name" "$hash" "$(date -u +%s)" > "$receipt.tmp"
mv "$receipt.tmp" "$receipt"
echo 'PC 1 verification recorded; no player data changed.'
