#!/usr/bin/env bash
# Source after common.sh. Check storage before creating any backup directory.
backup_storage_check() {
 local mode="${BACKUP_STORAGE_MODE:-hdd}" anchor docker_source
 [[ "${BACKUP_DIR:-}" = /* && "$BACKUP_DIR" != *..* && ! -L "$BACKUP_DIR" ]] || die 'Invalid backup directory'
 case "$mode" in
 hdd)
  [[ "${BACKUP_MOUNT:-}" = /* && "$BACKUP_MOUNT" != / && -n "${BACKUP_UUID:-}" ]] || die 'Configure HDD mount and UUID'
  [[ "$(realpath -m "$BACKUP_DIR")" = "$(realpath -m "$BACKUP_MOUNT")/"* ]] || die 'Backup path escapes HDD mount'
  mountpoint -q "$BACKUP_MOUNT" || die 'HDD not mounted; refusing SSD fallback'
  [[ "$(findmnt -nro UUID --target "$BACKUP_MOUNT")" = "$BACKUP_UUID" ]] || die 'Wrong HDD UUID'
  [[ "$(findmnt -nro SOURCE --target "$BACKUP_MOUNT")" != "$(findmnt -nro SOURCE --target /var/lib/docker)" ]] || die 'HDD backup must be on a different filesystem from Docker'
  anchor="$BACKUP_MOUNT"
  ;;
 ssd-staging)
  [[ "$BACKUP_DIR" = "$PVP_ROOT/backups-ssd" && "$(realpath -m "$BACKUP_DIR")" = "$(realpath -e "$PVP_ROOT")/backups-ssd" ]] || die 'SSD staging must be PVP_ROOT/backups-ssd, without symlink parents'
  anchor="$PVP_ROOT"
  docker_source="$(findmnt -nro SOURCE --target /var/lib/docker)"
  [[ -n "$docker_source" && "$(findmnt -nro SOURCE --target "$anchor")" = "$docker_source" ]] || die 'SSD staging must share the verified Docker SSD filesystem'
  ;;
 *) die 'BACKUP_STORAGE_MODE must be hdd or ssd-staging';;
 esac
 if [[ -e "$BACKUP_DIR" ]]; then anchor="$BACKUP_DIR"; fi
 [[ ",$(findmnt -nro OPTIONS --target "$anchor")," = *,rw,* ]] || die 'Backup filesystem is not writable'
 if [[ "$mode" = ssd-staging ]]; then
  [[ "$(findmnt -nro SOURCE --target "$anchor")" = "$docker_source" ]] || die 'SSD staging directory is on another filesystem'
 else
  [[ "$(findmnt -nro UUID --target "$anchor")" = "$BACKUP_UUID" ]] || die 'Backup directory is on another volume'
 fi
 [[ "${AGE_RECIPIENT:-}" = age1* ]] || die 'Configure off-machine age public recipient'
 [[ "${BACKUP_KEEP_DAYS:-30}" =~ ^[1-9][0-9]{0,2}$ ]] || die 'Invalid retention'
 [[ "${BACKUP_MIN_FREE_GIB:-20}" =~ ^[1-9][0-9]{0,2}$ && "${BACKUP_MIN_FREE_GIB:-20}" -ge 20 ]] || die 'Reserve at least 20 GiB for the live SSD'
 BACKUP_ANCHOR="$anchor"
}
backup_space_check() {
 local bytes="${1:-0}" free reserve=1073741824
 [[ "$bytes" =~ ^[0-9]{1,15}$ ]] || die 'Invalid database size'
 free="$(df --output=avail -B1 "$BACKUP_ANCHOR" | tail -1 | tr -d ' \r')"
 [[ "$free" =~ ^[0-9]{1,18}$ ]] || die 'Cannot determine free backup space'
 [[ "${BACKUP_STORAGE_MODE:-hdd}" != ssd-staging ]] || reserve=$(( ${BACKUP_MIN_FREE_GIB:-20} * 1073741824 ))
 (( free > bytes * 4 + reserve )) || die 'Insufficient backup space; no dump, pruning or fallback attempted'
}
backup_offsite_check() {
 local name hash verified extra now max stamp created
 [[ "${BACKUP_OFFSITE_MAX_HOURS:-36}" =~ ^[1-9][0-9]{0,2}$ ]] || die 'Invalid off-machine verification age'
 [[ -f "$PVP_ROOT/state/offsite-backup.receipt" && ! -L "$PVP_ROOT/state/offsite-backup.receipt" ]] || die 'Missing verified PC 1 copy; run copy-backups.ps1 first'
 read -r name hash verified extra < "$PVP_ROOT/state/offsite-backup.receipt"
 [[ "$name" != *-rehearsal.tar.age ]] || die 'Rehearsal receipt is not a production recovery point'
 [[ "$name" =~ ^pvp-[0-9]{8}T[0-9]{6}Z-[a-z-]+\.tar\.age$ && "$hash" =~ ^[0-9a-f]{64}$ && "$verified" =~ ^[0-9]{10}$ && -z "$extra" ]] || die 'Invalid off-machine receipt'
 now="$(date -u +%s)"; max=$(( ${BACKUP_OFFSITE_MAX_HOURS:-36} * 3600 ))
 (( verified <= now && now - verified <= max )) || die 'PC 1 verification is stale; copy backups again'
 [[ -f "$BACKUP_DIR/$name" && ! -L "$BACKUP_DIR/$name" ]] || die 'Acknowledged backup no longer exists'
 [[ "$(sha256sum "$BACKUP_DIR/$name" | cut -d ' ' -f1)" = "$hash" ]] || die 'Acknowledged backup hash changed'
 # Re-copying an old archive cannot make an old recovery point look current.
 stamp="${name#pvp-}"
 created="$(date -u -d "${stamp:0:4}-${stamp:4:2}-${stamp:6:2} ${stamp:9:2}:${stamp:11:2}:${stamp:13:2}" +%s)"
 (( created <= now && now - created <= max )) || die 'Off-machine recovery point is stale; create and copy a fresh backup'
 echo 'Recent verified PC 1 copy acknowledged.'
}
