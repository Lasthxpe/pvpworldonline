#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
mode="${1:-controlled}"; sizes="${2:-1 10 20 25 30}"; repeats="${3:-5}"; image_a="${4:?Pass immutable image A}"; image_b="${5:-$image_a}"
[[ "$mode" = controlled || "$mode" = capacity ]] || exit 1
[[ "$repeats" =~ ^[1-9][0-9]?$ ]] || exit 1
for n in $sizes; do [[ " 1 10 20 25 30 50 100 " = *" $n "* ]] || exit 1; done
for image in "$image_a" "$image_b"; do [[ "$image" =~ ^sha256:[a-f0-9]{64}$ ]] || { echo 'Use image IDs, not mutable tags'; exit 1; }; done
diagnostic_mode="${BENCH_DIAGNOSTICS:-off}"
[[ "$diagnostic_mode" = off || "$diagnostic_mode" = on || "$diagnostic_mode" = paired ]] || { echo 'BENCH_DIAGNOSTICS must be off/on/paired'; exit 1; }
[[ "$diagnostic_mode" != paired || "$image_a" = "$image_b" ]] || { echo 'Paired diagnostics require one identical image for overhead calibration'; exit 1; }
scripts="$(cd "$(dirname "$0")" && pwd)"; root="$(cd "$scripts/../../.." && pwd)"
host_uid="$(id -u)"; host_gid="$(id -g)"
(( host_uid > 0 && host_gid > 0 )) || { echo 'Run as pvpdeploy without sudo'; exit 1; }
token="$(python3 -c 'import secrets;print(secrets.token_hex(16))')"
requested_out="${BENCH_OUTPUT:-$root/reports/linux-benchmark-$(date -u +%Y%m%dT%H%M%SZ)-${token:0:8}}"
[[ ! -L "$requested_out" ]] || { echo 'Output cannot be a symlink'; exit 1; }
out="$(realpath -m "$requested_out")"
network=pvp-bench-isolated
lock="${TMPDIR:-/tmp}/pvpworld-benchmark.lock"
[[ ! -L "$lock" ]] || { echo 'Unsafe benchmark lock symlink'; exit 1; }
if [[ -e "$lock" ]]; then [[ -f "$lock" && "$(stat -c %u "$lock")" = "$host_uid" && "$(stat -c %a "$lock")" = 600 ]] || { echo 'Existing benchmark lock has unsafe owner/mode'; exit 1; }; fi
exec 8>>"$lock"
[[ "$(stat -c %u "$lock")" = "$host_uid" && "$(stat -c %a "$lock")" = 600 ]] || exit 1
flock -n 8 || { echo 'Benchmark already running'; exit 1; }
for name in pvp-bench-app pvp-bench-db pvp-bench-tool; do
 [[ -z "$(docker ps -aq --no-trunc --filter "name=^/$name$" )" ]] || { echo "Existing benchmark resource $name; inspect manually"; exit 1; }
done
[[ -z "$(docker network ls -q --no-trunc --filter "name=^$network$" )" ]] || { echo 'Existing benchmark network; inspect manually'; exit 1; }
db_image="$(docker image inspect "${BENCH_POSTGRES_IMAGE:-postgres@sha256:40865bc877a289da75963d97d72b59633f639fc5af7a4e856bfa3714cae5b536}" --format '{{.Id}}')"
[[ "$db_image" =~ ^sha256:[a-f0-9]{64}$ ]] || exit 1
python3 "$scripts/ownership.py" prepare "$out" "$scripts" "$mode"
helpers="$out/helpers"
printf '%s\n' "$db_image" > "$out/evidence/database-image.txt"
network_attempted=0; network_id=''
remove_container() {
 local name="$1" existing rid
 existing="$(docker ps -aq --no-trunc --filter "name=^/$name$" )" || return 1
 [[ -n "$existing" ]] || return 0
 rid="$(docker inspect "$name" | python3 "$scripts/ownership.py" owned container "$name" "$token" "$out" "$image_a" "$image_b" "$db_image")" || return 1
 if [[ "${2:-0}" = 1 ]]; then docker logs "$rid" > "$out/evidence/cleanup-$name-$rid.log" 2>&1 || true; fi
 if [[ "$name" = pvp-bench-db ]]; then docker rm -f -v "$rid" >/dev/null; else docker rm -f "$rid" >/dev/null; fi
}
cleanup() {
 local status=$? failed=0 rid existing
 trap - EXIT INT TERM
 for name in pvp-bench-tool pvp-bench-app pvp-bench-db; do remove_container "$name" 1 || failed=1; done
 if (( network_attempted && !failed )); then
  existing="$(docker network ls -q --no-trunc --filter "name=^$network$" )" || failed=1
  if [[ -n "$existing" ]]; then
   if rid="$(docker network inspect "$network" | python3 "$scripts/ownership.py" owned network "$network" "$token" "$out")" && [[ -z "$network_id" || "$rid" = "$network_id" ]]; then docker network rm "$rid" >/dev/null || failed=1
   else failed=1; fi
  fi
 fi
 if (( failed )); then echo 'Cleanup refused/failed; inspect token-labelled resources. All benchmark evidence retained.' >&2; return 1; fi
 return "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
network_attempted=1
network_id="$(docker network create --label pvpworld.role=linux-benchmark --label "pvpworld.run=$token" "$network")"
[[ "$network_id" =~ ^[a-f0-9]{64}$ ]] || exit 1
# Supplementary group grants access ONLY to this fresh workspace. Never --user.
node_access=(--group-add "$host_gid" -v "$helpers:/bench:ro")
bench_node() {
 docker run --rm --name pvp-bench-tool --label pvpworld.role=linux-benchmark --label "pvpworld.run=$token" "${node_access[@]}" -e 'NODE_OPTIONS=--import /bench/identity.mjs' "$@"
}
for entry in "a:$image_a" "b:$image_b"; do
 label="${entry%%:*}"; image="${entry#*:}"
 bench_node --network none --memory 512m -v "$out:/study" -e "BENCH_HOST_UID=$host_uid" -e "BENCH_HOST_GID=$host_gid" --entrypoint node "$image" /bench/access-check.mjs > "$out/evidence/image-$label-access.json"
done
python3 - "$out" <<'PY'
import json,sys
p=sys.argv[1];a=json.load(open(p+'/evidence/image-a-access.json'));b=json.load(open(p+'/evidence/image-b-access.json'))
assert a['uid']==b['uid']!=0 and a['gid']==b['gid'], 'Images use different/default-root identities'
for record in (a,b):
    probe=record['hostReadableProbe'];assert probe.startswith('evidence/access-') and '/' not in probe[len('evidence/'):]
    assert json.load(open(p+'/'+probe))['hostUID']==record['hostUID'], 'Host cannot read container output'
PY
if [[ "$mode" = controlled ]]; then app_limits=(--cpus 2 --memory 3g --memory-swap 3g); db_limits=(--cpus 1 --memory 512m --memory-swap 512m); buffers=64MB
else app_limits=(--memory 8g --memory-swap 8g); db_limits=(--memory 2g --memory-swap 2g); buffers=256MB; fi
database() {
 docker run -d --name pvp-bench-db --label pvpworld.role=linux-benchmark --label "pvpworld.run=$token" --network "$network" "${db_limits[@]}" -e POSTGRES_USER=bench -e POSTGRES_PASSWORD=linux-synthetic-only -e POSTGRES_DB=bench "$db_image" -c "shared_buffers=$buffers" -c track_io_timing=on >/dev/null
 for _ in $(seq 1 60); do docker exec --user postgres pvp-bench-db pg_isready -h 127.0.0.1 -U bench >/dev/null 2>&1 && return; sleep 1; done; return 1
}
env_db=(-e DATABASE_URL=postgresql://bench:linux-synthetic-only@pvp-bench-db:5432/bench -e WORLD_ID=perf-linux)
for entry in "a:$image_a" "b:$image_b"; do
 label="${entry%%:*}"; image="${entry#*:}"
 bench_node --network none --memory 512m --entrypoint node "$image" /bench/fingerprint.mjs > "$out/evidence/image-$label.json"
done
python3 - "$out" <<'PY'
import json,sys
p=sys.argv[1]; a=json.load(open(p+'/evidence/image-a.json'));b=json.load(open(p+'/evidence/image-b.json'))
assert a['node']==b['node']=='v24.22.3';assert a['geography']==b['geography']
for key in ['backend/runtime.js','backend/store.js','backend/config.js','ai-players.js','world-systems.js','capture-geometry.js','gear-rules.js','economy-rules.js','backend/world-loader.js','backend/world-stream.js','assets/territory-grid.js','package.json']:
    assert a['code'][key]==b['code'][key], 'Unrelated game/fixture change: '+key
PY
database
bench_node --network "$network" "${app_limits[@]}" -v "$out/private:/runbench" "${env_db[@]}" --entrypoint node "$image_a" /bench/seed.mjs
docker exec --user postgres pvp-bench-db pg_dump -U bench -d bench -Fc > "$out/private/fixture.dump"
sha256sum "$out/private/fixture.dump" > "$out/evidence/fixture.sha256"
remove_container pvp-bench-db
for round in $(seq 1 "$repeats"); do
 for players in $sizes; do
  if (( round % 2 )); then versions='a b'; else versions='b a'; fi
  [[ "$image_a" != "$image_b" || "$diagnostic_mode" = paired ]] || versions=a
  for version in $versions; do
   diagnostic_flag=0
   if [[ "$diagnostic_mode" = on || "$diagnostic_mode" = paired && "$version" = b ]]; then diagnostic_flag=1; fi
   image="$image_a"; [[ "$version" = a ]] || image="$image_b"
   id="r$round-n$players-$version"; run_dir="$out/private/$id"; mkdir "$run_dir"; chmod 2770 "$run_dir"
   database
   sha256sum --check "$out/evidence/fixture.sha256" >/dev/null
   docker exec --user postgres -i pvp-bench-db pg_restore -U bench -d bench --no-owner --no-acl --exit-on-error < "$out/private/fixture.dump"
   bench_node --network "$network" --memory 512m -v "$run_dir:/runbench" "${env_db[@]}" -e "BENCH_VARIANT=$id" --entrypoint node "$image_a" /bench/rebase.mjs
   python3 - "$run_dir/metadata.json" "$id" "$players" "$round" "$version" "$image" "$diagnostic_flag" <<'PY'
import json,sys
json.dump(dict(id=sys.argv[2],players=int(sys.argv[3]),round=int(sys.argv[4]),version=sys.argv[5],imageId=sys.argv[6],diagnosticEnabled=sys.argv[7]=='1'),open(sys.argv[1],'w'))
PY
   chmod 640 "$run_dir/metadata.json"
   docker run -d --name pvp-bench-app --label pvpworld.role=linux-benchmark --label "pvpworld.run=$token" --network "$network" "${app_limits[@]}" --init "${node_access[@]}" -v "$run_dir:/runbench" "${env_db[@]}" -e "BENCH_DIAGNOSTICS=$diagnostic_flag" -e NODE_ENV=development -e 'NODE_OPTIONS=--import /bench/identity.mjs --import /bench/instrument.mjs' -e BENCH_ALLOW_PROFILES=0 -e SAVE_FILE=/runbench/world.json -e WORLD_CACHE_DIR=/runbench/world-cache -e HOST=0.0.0.0 -e PORT=8770 -e PUBLIC_ORIGIN=http://127.0.0.1:18780 -e AI_PLAYERS=0 -e MAX_CONNECTIONS=100 -p 127.0.0.1:18780:8770 -p 127.0.0.1:18781:8771 "$image" >/dev/null
   for _ in $(seq 1 180); do curl --fail --silent http://127.0.0.1:18780/api/ready >/dev/null && break; sleep 1; done
   curl --fail --silent http://127.0.0.1:18780/api/ready >/dev/null
   docker inspect pvp-bench-app --format '{"image":"{{.Image}}","memory":{{.HostConfig.Memory}},"swap":{{.HostConfig.MemorySwap}},"nanoCPUs":{{.HostConfig.NanoCpus}}}' > "$out/evidence/$id-resources.json"
   # Snapshot host contention; probes also capture cgroup CPU, memory, PSI and GC during the run.
   { date -u; cat /proc/loadavg /proc/pressure/cpu /proc/pressure/memory; free -b; } > "$out/evidence/$id-host.txt"
   docker exec --user postgres pvp-bench-db psql -U bench -d bench -Atc "SELECT row_to_json(d) FROM pg_stat_database d WHERE datname='bench'" > "$out/evidence/$id-db-before.json"
   bench_node --network host --memory 1g -e "BENCH_DIAGNOSTICS=$diagnostic_flag" -v "$out:/study" -v "$run_dir:/runmeta:ro" -e BENCH_DIR=/study -e RUN_METADATA=/runmeta/metadata.json --entrypoint node "$image_a" /bench/driver.mjs | tee "$out/evidence/$id.log"
   docker exec --user postgres pvp-bench-db psql -U bench -d bench -Atc "SELECT row_to_json(d) FROM pg_stat_database d WHERE datname='bench'" > "$out/evidence/$id-db-after.json"
   docker exec --user postgres pvp-bench-db cat /sys/fs/cgroup/cpu.stat > "$out/evidence/$id-db-cpu.txt"
   docker logs pvp-bench-app > "$out/evidence/$id-server.log" 2>&1
   docker stats --no-stream pvp-bench-app pvp-bench-db > "$out/evidence/$id-stats.txt"
   remove_container pvp-bench-app; remove_container pvp-bench-db
  done
 done
done
python3 "$helpers/summarize.py" "$out"
if [[ "$diagnostic_mode" != off ]]; then python3 "$helpers/diagnostic-report.py" "$out"; fi
echo "Completed isolated study: $out. Never publish private/ (synthetic session tokens)."
