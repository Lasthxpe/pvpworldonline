#!/usr/bin/env bash
# CLI fixture tests: no Docker socket, game, provider, HDD or real database access.
set -Eeuo pipefail
source_dir="$(cd "$(dirname "$0")"; pwd)"
python3 "$source_dir/rehearsal-identity.test.py"
tmp="$(mktemp -d)"
[[ "$tmp" = "${TMPDIR:-/tmp}/tmp."* && "$tmp" != / ]] || exit 1
trap 'rm -rf -- "$tmp"' EXIT
export PVP_ROOT="$tmp/server" PVP_FIXTURE="$tmp/fixture" TEST_CASE=ok
mkdir -p "$PVP_ROOT/control" "$PVP_ROOT/config" "$PVP_FIXTURE" "$tmp/bin"
if [[ "$(uname -s)" = MINGW* || "$(uname -s)" = MSYS* ]]; then
 export PVP_FIXTURE="$(cygpath -m "$PVP_FIXTURE")"
fi
cp "$source_dir/"{common.sh,backup-storage.sh,backup-archive.sh,rehearse-backup.sh,rehearsal-identity.py,ack-backup.sh,db-audit.mjs} "$PVP_ROOT/control/"
age-keygen -o "$tmp/key" 2> "$tmp/key-info"
recipient="$(age-keygen -y "$tmp/key")"
cat > "$PVP_ROOT/config/runtime.env" <<ENV
POSTGRES_PASSWORD=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
WORLD_ID=synthetic-world
PUBLIC_ORIGIN=https://example.invalid
BACKUP_STORAGE_MODE=ssd-staging
BACKUP_DIR=$PVP_ROOT/backups-ssd
AGE_RECIPIENT=$recipient
POSTGRES_IMAGE=postgres@sha256:$(printf 'a%.0s' {1..64})
ENV
chmod 600 "$PVP_ROOT/config/runtime.env"
printf 'synthetic original dump\n' > "$tmp/source.dump"; chmod 600 "$tmp/source.dump"
printf '{"synthetic":true}\n' > "$tmp/expected.json"
snapshot_hash="$(sha256sum "$tmp/source.dump" | cut -d ' ' -f1)"
config_hash="$(sha256sum "$PVP_ROOT/config/runtime.env" | cut -d ' ' -f1)"
app="pvpworld:$(printf 'b%.0s' {1..40})"
real_age="$(command -v age)"
cat > "$tmp/bin/docker" <<SH
#!/bin/bash
exec python3 '$source_dir/rehearsal-fixture.py' "\$@"
SH
cat > "$tmp/bin/findmnt" <<'SH'
#!/bin/bash
[[ "$2" = OPTIONS ]] && echo rw,relatime || echo /dev/fixture-ssd
SH
cat > "$tmp/bin/df" <<'SH'
#!/bin/bash
echo Avail
[[ "$TEST_CASE" = disk-full ]] && echo 10 || echo 221190815744
SH
cat > "$tmp/bin/sleep" <<'SH'
#!/bin/bash
exit 0
SH
cat > "$tmp/bin/age" <<SH
#!/bin/bash
[[ "\$TEST_CASE" != encrypt-fail ]] || exit 1
exec '$real_age' "\$@"
SH
if [[ "$(uname -s)" = MINGW* || "$(uname -s)" = MSYS* ]]; then
 real_stat="$(command -v stat)"
 printf '#!/bin/bash\nif [[ "$1 $2" = "-c %%a" ]]; then echo 600; else exec %q "$@"; fi\n' "$real_stat" > "$tmp/bin/stat"
 printf '#!/bin/bash\nexit 0\n' > "$tmp/bin/flock"
 echo 'Windows fixture: mode/flock mocked; native Linux verification remains required.'
fi
chmod +x "$tmp/bin/"*
export PATH="$tmp/bin:$PATH"
run() { bash "$PVP_ROOT/control/rehearse-backup.sh" --isolated-rehearsal "$tmp/source.dump" "$snapshot_hash" "$app" "$tmp/expected.json"; }
count=0
for TEST_CASE in disk-full existing-name existing-volume image-mismatch restore-fail not-ready wrong-version audit-mismatch dump-fail list-fail encrypt-fail wrong-volume wrong-mount; do
 export TEST_CASE
 rm -f "$PVP_FIXTURE/docker.json" "$PVP_FIXTURE/commands.jsonl"
 if run > "$tmp/log" 2>&1; then echo "Unexpected rehearsal success: $TEST_CASE"; exit 1; fi
 python3 - "$PVP_FIXTURE/docker.json" "$TEST_CASE" <<'PY'
import json, pathlib, sys
p=pathlib.Path(sys.argv[1]); case=sys.argv[2]
if p.exists():
 s=json.loads(p.read_text())
 if case not in ('wrong-volume','wrong-mount'):
  assert not s['volume'] and not s['container'], (case,s)
 else:
  # Ambiguous identities must be retained, never forcibly removed.
  assert s['volume']
PY
 [[ -z "$(find "$PVP_ROOT" -name '*.tar.age.sha256' -o -name '.working-*')" ]] || { echo 'Failure left completed or plaintext archive'; exit 1; }
 count=$((count+1)); echo "PASS $TEST_CASE isolation/cleanup"
done
export TEST_CASE=cleanup-fail
rm -f "$PVP_FIXTURE/docker.json" "$PVP_FIXTURE/commands.jsonl"
if run > "$tmp/cleanup-fail.log" 2>&1; then echo 'Cleanup failure falsely reported success'; exit 1; fi
[[ -n "$(find "$PVP_ROOT/backups-ssd/rehearsals" -name '*.tar.age.sha256')" ]]
python3 - "$PVP_FIXTURE/docker.json" <<'PY'
import json,sys
s=json.load(open(sys.argv[1])); assert s['volume'] and s['container']
PY
# Delete only this test fixture's ciphertext before the next synthetic invocation.
[[ "$PVP_ROOT" = "$tmp/server" ]] || exit 1
find "$PVP_ROOT/backups-ssd/rehearsals" -maxdepth 1 -type f -name 'pvp-*-rehearsal.tar.age*' -delete
count=$((count+1)); echo 'PASS cleanup failure is nonzero and encrypted evidence retained'
export TEST_CASE=ok
rm -f "$PVP_FIXTURE/docker.json" "$PVP_FIXTURE/commands.jsonl"
run > "$tmp/success.log" 2>&1 || { cat "$tmp/success.log"; exit 1; }
python3 - "$PVP_FIXTURE/docker.json" <<'PY'
import json,sys
s=json.load(open(sys.argv[1])); assert not s['volume'] and not s['container']
PY
archive="$(find "$PVP_ROOT/backups-ssd/rehearsals" -name '*.tar.age')"
[[ -n "$archive" && -f "$archive.sha256" ]]
age --decrypt -i "$tmp/key" -o "$tmp/archive.tar" "$archive"
mkdir "$tmp/plain"; tar -xf "$tmp/archive.tar" -C "$tmp/plain"
(cd "$tmp/plain"; tail -n +3 manifest.txt | sha256sum -c -)
cmp "$tmp/expected.json" "$tmp/plain/audit.json"
[[ "$(sha256sum "$tmp/source.dump" | cut -d ' ' -f1)" = "$snapshot_hash" ]]
[[ "$(sha256sum "$PVP_ROOT/config/runtime.env" | cut -d ' ' -f1)" = "$config_hash" ]]
[[ ! -e "$PVP_ROOT/state/release.env" && ! -e "$PVP_ROOT/state/offsite-backup.receipt" ]]
[[ -z "$(find "$PVP_ROOT" -name '.working-*')" ]]
hash="$(sha256sum "$archive" | cut -d ' ' -f1)"
if bash "$PVP_ROOT/control/ack-backup.sh" "$(basename "$archive")" "$hash" > "$tmp/ack-fail.log" 2>&1; then exit 1; fi
bash "$PVP_ROOT/control/ack-backup.sh" "$(basename "$archive")" "$hash" --rehearsal > "$tmp/ack.log"
[[ -f "$PVP_ROOT/state/rehearsal-offsite-backup.receipt" && ! -e "$PVP_ROOT/state/offsite-backup.receipt" ]]
count=$((count+1)); echo 'PASS real encryption, manifests, original preservation, isolated receipt and successful cleanup'
echo "Rehearsal cases passed: $count (Docker/DB simulated, encryption real)"
