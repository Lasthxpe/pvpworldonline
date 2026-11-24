#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
export PVP_ROOT="${PVP_ROOT:-/srv/pvpworld}"
[[ "$PVP_ROOT" = /* && "$PVP_ROOT" != / ]] || { echo 'Invalid PVP_ROOT' >&2; exit 1; }
CONTROL="$PVP_ROOT/control"
RUNTIME="$PVP_ROOT/config/runtime.env"
die() { echo "ERROR: $*" >&2; exit 1; }
[[ -f "$RUNTIME" && ! -L "$RUNTIME" ]] || die 'Missing private runtime.env'
[[ "$(stat -c %a "$RUNTIME")" = 600 ]] || die 'runtime.env must have mode 600'
[[ "$(stat -c %u "$RUNTIME")" = "$(id -u)" ]] || die 'Wrong runtime.env owner'
# This is a trusted administrator-owned file, never a downloaded/user-supplied file.
set -a; source "$RUNTIME"; set +a
export STACK_NAME="${STACK_NAME:-pvpworld}"
[[ "$STACK_NAME" =~ ^[a-z][a-z0-9-]*$ ]] || die 'Invalid stack name'
[[ "${POSTGRES_PASSWORD:-}" =~ ^[a-fA-F0-9]{32,128}$ ]] || die 'Use a URL-safe hex DB password'
[[ -n "${WORLD_ID:-}" && "$WORLD_ID" != REPLACE* ]] || die 'Preserve source WORLD_ID'
[[ "${PUBLIC_ORIGIN:-}" = https://* ]] || die 'HTTPS PUBLIC_ORIGIN required'
mkdir -p "$PVP_ROOT/state" "$PVP_ROOT/releases" "$PVP_ROOT/staging"
export RELEASE="${RELEASE:-unconfigured}"
if [[ -f "$PVP_ROOT/state/release.env" ]]; then source "$PVP_ROOT/state/release.env"; export RELEASE; fi
dc() {
 local payment_mode="${COINREMITTER_MODE:-disabled}"
 local compose_files=(-f "$CONTROL/compose.yaml")
 case "$payment_mode" in
  disabled) ;;
  production)
   [[ -f "$CONTROL/coinremitter.compose.yaml" ]] || die 'Missing reviewed Coinremitter overlay'
   compose_files+=(-f "$CONTROL/coinremitter.compose.yaml") ;;
  *) die 'Invalid Coinremitter mode' ;;
 esac
 docker compose --project-name "$STACK_NAME" --env-file "$RUNTIME" "${compose_files[@]}" "$@"
}
payment_preflight() {
 if [[ "${COINREMITTER_MODE:-disabled}" = production ]]; then
  dc run --rm --no-deps -T -e NODE_OPTIONS= --entrypoint node game /app/deploy/linux/payment-preflight.mjs
 fi
}
lock_deploy() { exec 9>"$PVP_ROOT/state/deploy.lock"; flock -n 9 || die 'Another deployment/restore is running'; }
wait_ready() {
  for _ in $(seq 1 120); do
    if dc exec -T game node -e 'fetch("http://127.0.0.1:8770/api/ready").then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))' >/dev/null 2>&1; then return 0; fi
    sleep 2
  done
  return 1
}
authority() { [[ -f "$PVP_ROOT/config/authority-approved" ]] || die 'Not authorized as authoritative server; follow cutover checklist'; }
