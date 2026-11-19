#!/usr/bin/env bash
# Shared production/rehearsal writer. backup_db is supplied by the caller.
# No retention, Compose, resource creation, or off-machine acknowledgement here.
backup_archive() (
 set -Eeuo pipefail
 local target="$1" RUNTIME="$2"
 local stage files optional hash
 BACKUP_DIR="$(dirname "$target")"
 [[ "$(basename "$target")" =~ ^pvp-[0-9]{8}T[0-9]{6}Z-[a-z-]+$ ]] || die 'Invalid archive target'
 [[ ! -e "$target.tar.age" && ! -e "$target.tar.age.sha256" ]] || die 'Archive already exists'
stage="$(mktemp -d "$BACKUP_DIR/.working-XXXXXX")"
cleanup() {
 rm -f "$stage/database.dump" "$stage/runtime.env" "$stage/tunnel-token" "$stage/us-building-v2-plan.json" "$stage/audit.json" "$stage/migrations.txt" "$stage/archive.tar" "$stage/manifest.txt" "$stage/backup.tar.age" "$stage/backup.sha256"
 rmdir "$stage" 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
backup_db pg_dump -U mapwars -d mapwars -Fc > "$stage/database.dump"
[[ -s "$stage/database.dump" ]] || die 'Empty PostgreSQL dump'
backup_db pg_restore --list < "$stage/database.dump" > /dev/null
cp "$RUNTIME" "$stage/runtime.env"
files=(database.dump runtime.env)
for optional in tunnel-token repairs/us-building-v2-plan.json; do
 if [[ -f "$PVP_ROOT/config/$optional" ]]; then
  cp "$PVP_ROOT/config/$optional" "$stage/$(basename "$optional")"
  files+=("$(basename "$optional")")
 fi
done
{ echo "UTC=$(date -u +%FT%TZ)"; echo "RELEASE=$RELEASE"; (cd "$stage"; sha256sum "${files[@]}"); } > "$stage/manifest.txt"
if [[ -n "${3:-}" ]]; then
 for evidence in audit.json migrations.txt; do
  cp "$3/$evidence" "$stage/$evidence"
  files+=("$evidence")
 done
 # Include the comparison evidence in the same integrity manifest.
 (cd "$stage"; sha256sum audit.json migrations.txt) >> "$stage/manifest.txt"
fi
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
)
