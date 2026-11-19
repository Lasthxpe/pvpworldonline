#!/usr/bin/env bash
# Container-only tests. No Docker socket, host disks, network or production credentials.
set -Eeuo pipefail
ops="$(cd "$(dirname "$0")" && pwd)"
temp="$(mktemp -d)"; export PVP_ROOT="$temp/server"; mkdir -p "$PVP_ROOT/config" "$PVP_ROOT/control" "$temp/bin"
cp "$ops/common.sh" "$PVP_ROOT/control/"
printf 'POSTGRES_PASSWORD=%s\nWORLD_ID=synthetic\nPUBLIC_ORIGIN=https://synthetic.invalid\n' 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' > "$PVP_ROOT/config/runtime.env"
chmod 600 "$PVP_ROOT/config/runtime.env"
cat > "$temp/bin/docker" <<'SH'
#!/bin/sh
echo 'Unexpected Docker invocation: tests have no Docker socket' >&2
exit 99
SH
chmod +x "$temp/bin/docker"; export PATH="$temp/bin:$PATH"
passed=0
reject() { if "$@" >"$temp/out" 2>&1; then echo 'Expected rejection'; cat "$temp/out"; exit 1; fi; passed=$((passed+1)); }
reject bash -c 'source "$1/common.sh"; authority' _ "$ops"
grep -q 'Not authorized' "$temp/out"
reject bash "$ops/deploy.sh" invalid-revision
grep -q 'exact 40-character' "$temp/out"
chmod 644 "$PVP_ROOT/config/runtime.env"
reject bash -c 'source "$1/common.sh"' _ "$ops"
grep -q 'mode 600' "$temp/out"
chmod 600 "$PVP_ROOT/config/runtime.env"
reject bash "$ops/import-final.sh" /does-not-exist fake
grep -q 'Explicit final' "$temp/out"
reject bash "$ops/backup.sh" scheduled
grep -q 'HDD\|UUID' "$temp/out"
# One release lock must reject a concurrent operation.
bash -c 'source "$1/common.sh"; lock_deploy; touch "$PVP_ROOT/locked"; sleep 2' _ "$ops" & locker=$!
while [[ ! -f "$PVP_ROOT/locked" ]]; do sleep 0.05; done
reject bash -c 'source "$1/common.sh"; lock_deploy' _ "$ops"
grep -q 'Another deployment' "$temp/out"; wait "$locker"
reject bash "$ops/benchmark/run.sh" unsupported '1' 1 fake
reject bash "$ops/benchmark/run.sh" controlled '1000' 1 fake
reject bash "$ops/benchmark/run.sh" controlled '1' 1 pvpworld:latest
echo "PASS: $passed authority/permissions/argument/mount/concurrency safety guards"
