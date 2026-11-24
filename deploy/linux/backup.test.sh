#!/usr/bin/env bash
# Isolated fixture only. Requires Linux bash/coreutils and age; never invokes Docker.
set -Eeuo pipefail
source_dir="$(cd "$(dirname "$0")"; pwd)"
tmp="$(mktemp -d)"
[[ "$tmp" = "${TMPDIR:-/tmp}/tmp."* && "$tmp" != / ]] || exit 1
trap 'rm -rf -- "$tmp"' EXIT
export PVP_ROOT="$tmp/server" TEST_BIN="$tmp/bin" TEST_CASE=ok
mkdir -p "$PVP_ROOT/control" "$PVP_ROOT/config" "$TEST_BIN" "$tmp/hdd"
cp "$source_dir/"{common.sh,backup.sh,backup-storage.sh,backup-archive.sh,ack-backup.sh} "$PVP_ROOT/control/"
# Git Bash can exercise control flow on Windows. Permissions/flock need native
# Linux verification and are explicitly mocked ONLY in this test fixture.
if [[ "$(uname -s)" = MINGW* || "$(uname -s)" = MSYS* ]]; then
 real_stat="$(command -v stat)"
 printf '#!/bin/bash\nif [[ "$1 $2" = "-c %%a" ]]; then echo 600; else exec %q "$@"; fi\n' "$real_stat" > "$TEST_BIN/stat"
 printf '#!/bin/bash\nexit 0\n' > "$TEST_BIN/flock"
 echo 'Windows fixture: stat mode/flock mocked; native Linux validation still required.'
fi
age-keygen -o "$tmp/key" 2> "$tmp/key-info"
recipient="$(age-keygen -y "$tmp/key")"
cat > "$TEST_BIN/findmnt" <<'SH'
#!/bin/bash
case "$3" in
 OPTIONS) [[ "$TEST_CASE" != readonly ]] && echo rw,relatime || echo ro,relatime;;
 UUID) [[ "$TEST_CASE" != wrong-uuid ]] && echo test-uuid || echo wrong;;
 SOURCE) if [[ "$*" = *hdd* && "$TEST_CASE" != same-fs ]]; then echo /dev/fixture-hdd; else echo /dev/fixture-ssd; fi;;
 *) exit 1;;
esac
SH
# findmnt arguments are '-nro FIELD --target PATH': FIELD is argument 2.
sed -i 's/case "$3"/case "$2"/' "$TEST_BIN/findmnt"
cat > "$TEST_BIN/mountpoint" <<'SH'
#!/bin/bash
[[ "$TEST_CASE" != missing-volume ]]
SH
cat > "$TEST_BIN/df" <<'SH'
#!/bin/bash
echo Avail
[[ "$TEST_CASE" != disk-full ]] && echo 221190815744 || echo 100
SH
cat > "$TEST_BIN/docker" <<'SH'
#!/bin/bash
if [[ "$*" = *pg_database_size* ]]; then echo 1024
elif [[ "$*" = *pg_dump* ]]; then
 echo 'synthetic database fixture'
 if [[ "$TEST_CASE" = dump-fail || "$TEST_CASE" = dump-disk-full ]]; then echo 'simulated write failure / ENOSPC' >&2; exit 1; fi
elif [[ "$*" = *pg_restore* ]]; then cat >/dev/null; [[ "$TEST_CASE" != restore-fail ]]
else echo 'Unexpected Docker command blocked' >&2; exit 99; fi
SH
real_age="$(command -v age)"; real_tar="$(command -v tar)"; real_mv="$(command -v mv)"
cat > "$TEST_BIN/age" <<SH
#!/bin/bash
if [[ "\$TEST_CASE" = encrypt-fail || "\$TEST_CASE" = encrypt-disk-full ]]; then
 while [[ \$# -gt 0 ]]; do if [[ "\$1" = -o ]]; then shift; echo partial > "\$1"; break; fi; shift; done
 echo 'simulated encryption/write failure' >&2; exit 1
fi
exec '$real_age' "\$@"
SH
cat > "$TEST_BIN/tar" <<SH
#!/bin/bash
[[ "\$TEST_CASE" != tar-fail ]] || exit 1
exec '$real_tar' "\$@"
SH
cat > "$TEST_BIN/mv" <<SH
#!/bin/bash
if [[ "\$TEST_CASE" = publish-fail && "\$*" = *backup.sha256* ]]; then exit 1; fi
exec '$real_mv' "\$@"
SH
chmod +x "$TEST_BIN/"*
export PATH="$TEST_BIN:$PATH"
configure() {
 local mode="$1" dir="$2"
 cat > "$PVP_ROOT/config/runtime.env" <<ENV
POSTGRES_PASSWORD=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
WORLD_ID=synthetic-world
PUBLIC_ORIGIN=https://example.invalid
BACKUP_STORAGE_MODE=$mode
BACKUP_DIR=$dir
BACKUP_MOUNT=$tmp/hdd
BACKUP_UUID=test-uuid
AGE_RECIPIENT=$recipient
BACKUP_KEEP_DAYS=30
ENV
 chmod 600 "$PVP_ROOT/config/runtime.env"
}
count=0
# The SSD upgrade command must include the archive dependency, not only its caller.
grep -F 'install -m 700 deploy/linux/{common.sh,backup-storage.sh,backup-archive.sh,backup.sh,ack-backup.sh,backup-readiness.sh,preflight.sh,deploy.sh}' "$source_dir/SSD-ONLY.md" >/dev/null
count=$((count+1)); echo 'PASS documented SSD install includes shared archive dependency'
reject() {
 local label="$1"
 if bash "$PVP_ROOT/control/backup.sh" test > "$tmp/log" 2>&1; then echo "Unexpected success: $label"; exit 1; fi
 [[ -f "$BACKUP_TEST_DIR/pvp-20000101T000000Z-old.tar.age" ]] || { echo 'Failure pruned old recovery point'; exit 1; }
 [[ -z "$(find "$BACKUP_TEST_DIR" -name '*.sha256' ! -name '*20000101*' -print -quit)" ]] || { echo 'Failure published completion marker'; exit 1; }
 [[ -z "$(find "$BACKUP_TEST_DIR" -name '.working-*' -print -quit)" ]] || { echo 'Failure left plaintext staging'; exit 1; }
 count=$((count+1)); echo "PASS $label"
}
export BACKUP_TEST_DIR="$PVP_ROOT/backups-ssd"
mkdir -p "$BACKUP_TEST_DIR"
echo retained > "$BACKUP_TEST_DIR/pvp-20000101T000000Z-old.tar.age"
echo retained > "$BACKUP_TEST_DIR/pvp-20000101T000000Z-old.tar.age.sha256"
touch -d '2000-01-01' "$BACKUP_TEST_DIR/"*
configure hdd "$tmp/hdd/pvpworld"
export TEST_CASE=missing-volume; reject missing-volume
[[ ! -e "$tmp/hdd/pvpworld" ]]
export TEST_CASE=wrong-uuid; reject wrong-uuid
export TEST_CASE=same-fs; reject hdd-on-docker-filesystem
configure ssd-staging "$tmp/hdd/pvpworld"
export TEST_CASE=ok; reject ssd-mode-wrong-directory
configure invalid "$BACKUP_TEST_DIR"; reject invalid-mode
configure ssd-staging "$BACKUP_TEST_DIR"
if [[ "$(uname -s)" = Linux ]]; then
 (exec 9>"$PVP_ROOT/state/deploy.lock"; flock -n 9; export TEST_CASE=ok; reject overlapping-deployment)
 count=$((count+1))
fi
for TEST_CASE in readonly disk-full dump-fail dump-disk-full restore-fail tar-fail encrypt-fail encrypt-disk-full publish-fail; do
 export TEST_CASE; reject "$TEST_CASE"
done
export TEST_CASE=ok
# A missing archive helper must fail closed without publishing or pruning backups.
mv "$PVP_ROOT/control/backup-archive.sh" "$tmp/backup-archive.saved"
reject missing-archive-helper
mv "$tmp/backup-archive.saved" "$PVP_ROOT/control/backup-archive.sh"
# Atomic completion check: unpaired ciphertext from publish failure is ignored.
find "$BACKUP_TEST_DIR" -name '*-test.tar.age' -delete
bash "$PVP_ROOT/control/backup.sh" success > "$tmp/success.log" 2>&1
archive="$(find "$BACKUP_TEST_DIR" -name '*-success.tar.age')"
[[ -n "$archive" && -f "$archive.sha256" ]]
age --decrypt -i "$tmp/key" -o "$tmp/archive.tar" "$archive"
mkdir "$tmp/plain"; tar -xf "$tmp/archive.tar" -C "$tmp/plain"
(cd "$tmp/plain"; tail -n +3 manifest.txt | sha256sum -c -)
[[ ! -f "$BACKUP_TEST_DIR/pvp-20000101T000000Z-old.tar.age" ]]
count=$((count+1)); echo 'PASS SSD success / real age decryption / complete manifest / retention'
check_offsite() { bash -c 'source "$PVP_ROOT/control/common.sh"; source "$CONTROL/backup-storage.sh"; backup_storage_check; backup_offsite_check' > "$tmp/check.log" 2>&1; }
if check_offsite; then exit 1; fi
hash="$(sha256sum "$archive" | cut -d ' ' -f1)"
if bash "$PVP_ROOT/control/ack-backup.sh" "$(basename "$archive")" "$(printf '0%.0s' {1..64})" > "$tmp/bad-ack.log" 2>&1; then exit 1; fi
[[ ! -e "$PVP_ROOT/state/offsite-backup.receipt" ]]
bash "$PVP_ROOT/control/ack-backup.sh" "$(basename "$archive")" "$hash"
check_offsite; count=$((count+1)); echo 'PASS independent-copy acknowledgement gate'
cp "$PVP_ROOT/state/offsite-backup.receipt" "$tmp/good-receipt"
sed -i 's/ [0-9]*$/ 1000000000/' "$PVP_ROOT/state/offsite-backup.receipt"
if check_offsite; then exit 1; fi
cp "$tmp/good-receipt" "$PVP_ROOT/state/offsite-backup.receipt"
old="$BACKUP_TEST_DIR/pvp-20000101T000000Z-old.tar.age"
cp "$archive" "$old"
printf '%s %s %s\n' "$(basename "$old")" "$hash" "$(date -u +%s)" > "$PVP_ROOT/state/offsite-backup.receipt"
if check_offsite; then exit 1; fi
cp "$tmp/good-receipt" "$PVP_ROOT/state/offsite-backup.receipt"
echo tamper >> "$archive"
if check_offsite; then exit 1; fi
count=$((count+1)); echo 'PASS stale/corrupted off-machine receipt rejected'
# Legacy HDD mode still produces valid encrypted backups.
configure hdd "$tmp/hdd/pvpworld"
bash "$PVP_ROOT/control/backup.sh" hdd > "$tmp/hdd.log" 2>&1
[[ -n "$(find "$tmp/hdd/pvpworld" -name '*.sha256')" ]]
count=$((count+1)); echo 'PASS HDD compatibility'
echo "Backup cases passed: $count (synthetic database commands, real encryption)"
