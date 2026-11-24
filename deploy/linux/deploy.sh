#!/usr/bin/env bash
set -Eeuo pipefail
source "$(dirname "$0")/common.sh"
lock_deploy
revision="${1:-}"
[[ "$revision" =~ ^[0-9a-f]{40}$ ]] || die 'Pass an exact 40-character Git commit'
if [[ "${2:-}" != --prepare-only && -f "$PVP_ROOT/state/schema-recovery-required" ]]; then die 'Resolve the previous schema recovery incident before another deployment'; fi
ssd_free="$(df --output=avail -B1 "$PVP_ROOT" | tail -1 | tr -d ' ')"
(( ssd_free > 10737418240 )) || die 'Keep at least 10 GiB free on the release/SSD filesystem before building'
[[ "${NODE_BASE:-}" = *@sha256:* && "${POSTGRES_IMAGE:-}" = *@sha256:* ]] || die 'Pin Node and PostgreSQL image digests'
repo="$PVP_ROOT/repository.git"
[[ -d "$repo" ]] || die 'Initialize the read-only private Git mirror first'
git --git-dir="$repo" fetch --prune --tags origin
[[ "$(git --git-dir="$repo" rev-parse --verify "$revision^{commit}")" = "$revision" ]] || die 'Unknown commit'
# Only deploy commits reachable from the reviewed main branch or a release tag.
git --git-dir="$repo" branch -r --contains "$revision" | grep -qE '^[*[:space:]]*origin/main$' || git --git-dir="$repo" tag --contains "$revision" | grep -q '^v' || die 'Revision is not on main or a versioned release'
release="$PVP_ROOT/releases/$revision"
if [[ ! -e "$release" ]]; then git --git-dir="$repo" worktree add --detach "$release" "$revision"; fi
[[ "$(git -C "$release" rev-parse HEAD)" = "$revision" ]] || die 'Wrong release worktree'
[[ -z "$(git -C "$release" status --porcelain)" ]] || die 'Dirty release'
[[ -d "$PVP_ROOT/shared/assets-country" ]] || die 'Install verified country artifact first'
mkdir -p "$release/assets/country"
cp -a "$PVP_ROOT/shared/assets-country/." "$release/assets/country/"
docker run --rm --network none -v "$release:/source:ro" --entrypoint node "$NODE_BASE" /source/deploy/linux/assets.mjs verify /source
docker build --build-arg "NODE_BASE=$NODE_BASE" --build-arg "REVISION=$revision" -f "$release/deploy/linux/Dockerfile" -t "pvpworld:$revision" "$release"
docker run --rm --network none --entrypoint node "pvpworld:$revision" -e 'if(process.version!=="v24.22.3")process.exit(1)'
if [[ "${2:-}" = --prepare-only ]]; then echo "Built private release $revision; no database or game started"; exit 0; fi
authority
source "$CONTROL/backup-storage.sh"
backup_storage_check
backup_space_check
backup_offsite_check
previous="$RELEASE"; export RELEASE="$revision"
dc config --quiet
payment_preflight
db_id="$(dc ps -a -q db)"
if [[ -n "$db_id" ]]; then
 [[ "$(docker inspect "$db_id" --format '{{.State.Running}}')" = true ]] || die 'Existing DB is stopped; investigate before deploying'
 [[ "$(docker inspect "$db_id" --format '{{.Image}}')" = "$(docker image inspect "$POSTGRES_IMAGE" --format '{{.Id}}')" ]] || die 'Database image changed: perform separate reviewed maintenance'
else
 dc up -d db
fi
for _ in $(seq 1 60); do dc exec -T db pg_isready -U mapwars -d mapwars >/dev/null 2>&1 && break; sleep 1; done
dc run --rm --no-deps -T -e NODE_OPTIONS= -v "$CONTROL:/ops:ro" game node /ops/schema.mjs > "$PVP_ROOT/state/schema-plan.json"
pending="$(docker run --rm --network none -v "$PVP_ROOT/state:/state:ro" --entrypoint node "$NODE_BASE" -e 'console.log(JSON.parse(require("fs").readFileSync("/state/schema-plan.json")).pending.length)')"
if [[ "$pending" != 0 && "${2:-}" != --allow-migrations ]]; then die 'New migrations need review and --allow-migrations; old game remains running'; fi
PVP_DEPLOY_LOCK_HELD=1 "$CONTROL/backup.sh" predeploy
if [[ "$previous" != unconfigured ]]; then
 [[ -f "$PVP_ROOT/state/current-runtime.env" ]] || die 'Missing previous release configuration snapshot'
 printf 'RELEASE=%s\n' "$previous" > "$PVP_ROOT/state/previous.env"
 cp "$PVP_ROOT/state/current-runtime.env" "$PVP_ROOT/state/previous-runtime.env"
fi
dc stop game
if [[ "$pending" != 0 ]]; then
  printf '%s\n' "$revision" > "$PVP_ROOT/state/schema-recovery-required"
  dc run --rm --no-deps -T -e NODE_OPTIONS= -v "$CONTROL:/ops:ro" game node /ops/schema.mjs --apply
fi
if dc up -d --no-deps game && wait_ready && [[ "$(dc exec -T game cat /app/REVISION | tr -d '\r\n')" = "$revision" ]] && [[ "$(docker inspect "$(dc ps -q game)" --format '{{index .Config.Labels "org.opencontainers.image.revision"}}')" = "$revision" ]]; then
 printf 'RELEASE=%s\n' "$revision" > "$PVP_ROOT/state/release.env.tmp"; mv "$PVP_ROOT/state/release.env.tmp" "$PVP_ROOT/state/release.env"
 cp "$RUNTIME" "$PVP_ROOT/state/current-runtime.env"
 rm -f "$PVP_ROOT/state/schema-recovery-required"
 echo "Ready: $revision (public tunnel unchanged)"
else
 dc stop game || true
 approval="$PVP_ROOT/config/rollback-from-$revision"
 if [[ "$pending" = 0 && "$previous" != unconfigured && -f "$approval" && "$(cat "$approval")" = "$previous" ]]; then
  cp "$PVP_ROOT/state/previous-runtime.env" "$RUNTIME"
  set -a; source "$RUNTIME"; set +a; export RELEASE="$previous"
  dc up -d --no-deps game; wait_ready || die 'Previous release also failed'
  echo 'Previously approved compatible application/config restored; deployment FAILED' >&2
 fi
 die 'New release failed. Schema changes require manual recovery; inspect protected state/logs.'
fi
