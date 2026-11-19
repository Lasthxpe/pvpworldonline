#!/usr/bin/env bash
source "$(dirname "$0")/common.sh"
lock_deploy
[[ "${3:-}" = --final-cutover ]] || die 'Explicit final cutover authorization required'
[[ ! -f "$PVP_ROOT/config/authority-approved" ]] || die 'Authority already approved; never overwrite an active world'
[[ -z "$(dc ps -q game)" && -z "$(dc --profile public ps -q tunnel)" ]] || die 'Game/tunnel must be stopped'
dump="$(realpath "${1:?database.dump}")"; expected="${2:?SHA256}"
[[ "$expected" =~ ^[a-f0-9]{64}$ && "$(sha256sum "$dump" | cut -d' ' -f1)" = "$expected" ]] || die 'Invalid dump hash'
dc up -d db
for _ in $(seq 1 60); do dc exec -T db pg_isready -U mapwars -d mapwars >/dev/null 2>&1 && break; sleep 1; done
tables="$(dc exec -T db psql -U mapwars -d mapwars -Atc "SELECT count(*) FROM pg_tables WHERE schemaname='public'" | tr -d '\r\n')"
[[ "$tables" = 0 ]] || die 'Target database is not empty. Retained unchanged; provision a separate empty volume after review.'
dc exec -T db pg_restore -U mapwars -d mapwars --no-owner --no-acl --exit-on-error < "$dump"
echo 'Final snapshot restored; game and tunnel remain stopped. Verify audit BEFORE granting authority.'
