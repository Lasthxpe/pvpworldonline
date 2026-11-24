#!/usr/bin/env bash
source "$(dirname "$0")/common.sh"
source "$CONTROL/backup-storage.sh"
backup_storage_check
backup_space_check
backup_offsite_check
docker version --format '{{.Server.Version}}'
docker compose version
dc config --quiet
payment_preflight
[[ "$(stat -c %a "$PVP_ROOT/config")" = 700 ]] || die 'Private config directory must have mode 700'
[[ "${POSTGRES_IMAGE:-}" = postgres@sha256:* ]] || die 'Pin PostgreSQL 17 digest'
[[ "${NODE_BASE:-}" = *@sha256:* ]] || die 'Pin Node 24.22.3 digest'
[[ "${METRICS_TOKEN:-}" != REPLACE* && ${#METRICS_TOKEN} -ge 32 ]] || die 'Set strong private metrics token'
[[ ! -f "$PVP_ROOT/config/tunnel-token" || "$(stat -c %a "$PVP_ROOT/config/tunnel-token")" = 644 ]] || die 'Tunnel token must be readable by cloudflared container; config DIRECTORY stays mode 700'
df -h /var/lib/docker "$PVP_ROOT"
if [[ "$RELEASE" != unconfigured && -n "$(dc ps -q db)" ]]; then
 dc run --rm --no-deps -T -e NODE_OPTIONS= -v "$CONTROL:/ops:ro" game node /ops/schema.mjs > "$PVP_ROOT/state/preflight-schema.json"
else
 echo 'World/schema/private-repair validation will run after the private restore and release build, before game replacement.'
fi
echo 'Configuration syntax passed. Provider credentials and final cutover are NOT tested.'
