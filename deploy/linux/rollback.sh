#!/usr/bin/env bash
source "$(dirname "$0")/common.sh"
lock_deploy; authority
[[ ! -f "$PVP_ROOT/state/schema-recovery-required" ]] || die 'Schema changed: manual recovery required'
[[ -f "$PVP_ROOT/state/previous.env" ]] || die 'No previous release'
source "$PVP_ROOT/state/previous.env"; export RELEASE
dc run --rm --no-deps -T -e NODE_OPTIONS= -v "$CONTROL:/ops:ro" game node /ops/schema.mjs > "$PVP_ROOT/state/rollback-schema.json"
[[ "$(docker run --rm --network none -v "$PVP_ROOT/state:/state:ro" --entrypoint node "$NODE_BASE" -e 'console.log(JSON.parse(require("fs").readFileSync("/state/rollback-schema.json")).pending.length)')" = 0 ]] || die 'Rollback requires schema review'
# Application rollback retains the CURRENT database. It never restores stale balances.
[[ "${1:-}" = --confirm-compatible ]] || die 'Review config/schema compatibility, then use --confirm-compatible'
dc stop game; dc up -d --no-deps game; wait_ready || die 'Rollback not ready'
printf 'RELEASE=%s\n' "$RELEASE" > "$PVP_ROOT/state/release.env"
echo "Rolled back application to $RELEASE; data preserved"
