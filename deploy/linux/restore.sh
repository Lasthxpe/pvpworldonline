#!/usr/bin/env bash
source "$(dirname "$0")/common.sh"
lock_deploy
dump="$(realpath "${1:?Pass a decrypted database.dump}")"
expected="${2:?Pass its SHA256}"
[[ "$expected" =~ ^[a-f0-9]{64}$ && -f "$dump" ]] || die 'Invalid dump/hash'
[[ "$(sha256sum "$dump" | cut -d' ' -f1)" = "$expected" ]] || die 'Dump SHA256 mismatch'
[[ "${3:-}" = --isolated-rehearsal ]] || die 'Only isolated restores are automated. Never overwrite the production database.'
name="pvp-restore-$(date -u +%Y%m%d%H%M%S)-$$"
result="$PVP_ROOT/state/$name"
mkdir -m 700 "$result"
password="$(openssl rand -hex 32)"
restore_id=''
cleanup() { if [[ -n "$restore_id" ]]; then docker rm -f -v "$restore_id" >/dev/null 2>&1 || true; fi; }
trap cleanup EXIT
# No networks, ports, application, public ingress or real-provider notifications.
restore_id="$(docker run -d --name "$name" --label pvpworld.role=restore-rehearsal --network none --memory 1g -e POSTGRES_PASSWORD="$password" "$POSTGRES_IMAGE")"
for _ in $(seq 1 60); do docker exec "$name" pg_isready -U postgres >/dev/null 2>&1 && break; sleep 1; done
docker exec "$name" createdb -U postgres rehearsal
docker exec -i "$name" pg_restore -U postgres -d rehearsal --no-owner --no-acl --exit-on-error < "$dump"
docker exec "$name" psql -U postgres -d rehearsal -v ON_ERROR_STOP=1 -c 'ANALYZE' > /dev/null
docker exec "$name" psql -U postgres -d rehearsal -Atc 'SELECT version,checksum FROM schema_migrations ORDER BY version' > "$result/migrations.txt"
# Use pg client in release image sharing ONLY the isolated container network namespace.
docker run --rm --network "container:$name" --memory 512m -e "DATABASE_URL=postgresql://postgres:$password@127.0.0.1:5432/rehearsal" -v "$CONTROL:/ops:ro" --entrypoint node "pvpworld:$RELEASE" /ops/db-audit.mjs > "$result/audit.json"
if [[ -n "${4:-}" ]]; then cmp "$4" "$result/audit.json" || die 'Aggregate/fingerprint audit differs'; fi
echo "Full isolated restore passed: $result/audit.json"
