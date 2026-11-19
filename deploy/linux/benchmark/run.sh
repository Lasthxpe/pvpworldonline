#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
mode="${1:-controlled}"; sizes="${2:-1 10 20 25 30}"; repeats="${3:-5}"; image_a="${4:?Pass immutable image A}"; image_b="${5:-$image_a}"
[[ "$mode" = controlled || "$mode" = capacity ]] || exit 1
[[ "$repeats" =~ ^[1-9][0-9]?$ ]] || exit 1
for n in $sizes; do [[ " 1 10 20 25 30 50 100 " = *" $n "* ]] || exit 1; done
for image in "$image_a" "$image_b"; do [[ "$image" =~ ^sha256:[a-f0-9]{64}$ ]] || { echo 'Use image IDs, not mutable tags'; exit 1; }; done
scripts="$(cd "$(dirname "$0")" && pwd)"; root="$(cd "$scripts/../../.." && pwd)"
out="${BENCH_OUTPUT:-$root/reports/linux-benchmark-$(date -u +%Y%m%dT%H%M%SZ)}"
mkdir -p "$out/private" "$out/evidence"; chmod 700 "$out" "$out/private"
[[ ! -e "$out/private/fixture.dump" ]] || { echo 'Choose a fresh output directory'; exit 1; }
cp "$scripts/$mode.json" "$out/config.json"
uid="$(id -u):$(id -g)"; network=pvp-bench-isolated
exec 8>/tmp/pvpworld-benchmark.lock; flock -n 8 || { echo 'Benchmark already running'; exit 1; }
for name in pvp-bench-app pvp-bench-db; do if docker inspect "$name" >/dev/null 2>&1; then echo "Existing benchmark resource $name; inspect it manually"; exit 1; fi; done
if docker network inspect "$network" >/dev/null 2>&1; then echo 'Existing benchmark network; inspect manually'; exit 1; fi
db_image="$(docker image inspect "${BENCH_POSTGRES_IMAGE:-postgres@sha256:40865bc877a289da75963d97d72b59633f639fc5af7a4e856bfa3714cae5b536}" --format '{{.Id}}')"
printf '%s\n' "$db_image" > "$out/evidence/database-image.txt"
docker network create "$network" >/dev/null
cleanup() { for n in pvp-bench-app pvp-bench-db; do if [[ "$(docker inspect "$n" --format '{{index .Config.Labels "pvpworld.role"}}' 2>/dev/null || true)" = linux-benchmark ]]; then docker rm -f -v "$n" >/dev/null 2>&1 || true; fi; done; docker network rm "$network" >/dev/null 2>&1 || true; }
trap cleanup EXIT
if [[ "$mode" = controlled ]]; then app_limits=(--cpus 2 --memory 3g --memory-swap 3g); db_limits=(--cpus 1 --memory 512m --memory-swap 512m); buffers=64MB
else app_limits=(--memory 8g --memory-swap 8g); db_limits=(--memory 2g --memory-swap 2g); buffers=256MB; fi
database() {
 docker run -d --name pvp-bench-db --label pvpworld.role=linux-benchmark --network "$network" "${db_limits[@]}" -e POSTGRES_USER=bench -e POSTGRES_PASSWORD=linux-synthetic-only -e POSTGRES_DB=bench "$db_image" -c "shared_buffers=$buffers" -c track_io_timing=on >/dev/null
 for _ in $(seq 1 60); do docker exec pvp-bench-db pg_isready -h 127.0.0.1 -U bench >/dev/null 2>&1 && return; sleep 1; done; return 1
}
env_db=(-e DATABASE_URL=postgresql://bench:linux-synthetic-only@pvp-bench-db:5432/bench -e WORLD_ID=perf-linux)
for entry in "a:$image_a" "b:$image_b"; do
 label="${entry%%:*}"; image="${entry#*:}"
 docker run --rm --network none --memory 512m --user "$uid" -v "$scripts:/bench:ro" --entrypoint node "$image" /bench/fingerprint.mjs > "$out/evidence/image-$label.json"
done
python3 - "$out" <<'PY'
import json,sys
p=sys.argv[1]; a=json.load(open(p+'/evidence/image-a.json'));b=json.load(open(p+'/evidence/image-b.json'))
assert a['node']==b['node']=='v24.22.3';assert a['geography']==b['geography']
for key in ['backend/runtime.js','backend/store.js','backend/config.js','ai-players.js','world-systems.js','capture-geometry.js','gear-rules.js','economy-rules.js','backend/world-loader.js','backend/world-stream.js','assets/territory-grid.js','package.json']:
    assert a['code'][key]==b['code'][key], 'Unrelated game/fixture change: '+key
PY
database
docker run --rm --network "$network" "${app_limits[@]}" --user "$uid" -v "$scripts:/bench:ro" -v "$out/private:/runbench" "${env_db[@]}" --entrypoint node "$image_a" /bench/seed.mjs
docker exec pvp-bench-db pg_dump -U bench -d bench -Fc -f /tmp/fixture.dump
docker cp pvp-bench-db:/tmp/fixture.dump "$out/private/fixture.dump"
sha256sum "$out/private/fixture.dump" > "$out/evidence/fixture.sha256"
docker rm -f -v pvp-bench-db >/dev/null
for round in $(seq 1 "$repeats"); do
 for players in $sizes; do
  if (( round % 2 )); then versions='a b'; else versions='b a'; fi
  [[ "$image_a" != "$image_b" ]] || versions=a
  for version in $versions; do
   image="$image_a"; [[ "$version" = a ]] || image="$image_b"
   id="r$round-n$players-$version"; run_dir="$out/private/$id"; mkdir -p "$run_dir"
   database
   docker cp "$out/private/fixture.dump" pvp-bench-db:/tmp/fixture.dump
   docker exec pvp-bench-db pg_restore -U bench -d bench --no-owner --no-acl --exit-on-error /tmp/fixture.dump
   docker run --rm --network "$network" --memory 512m --user "$uid" -v "$scripts:/bench:ro" -v "$run_dir:/runbench" "${env_db[@]}" -e "BENCH_VARIANT=$id" --entrypoint node "$image_a" /bench/rebase.mjs
   python3 - "$run_dir/metadata.json" "$id" "$players" "$round" "$version" "$image" <<'PY'
import json,sys
json.dump(dict(id=sys.argv[2],players=int(sys.argv[3]),round=int(sys.argv[4]),version=sys.argv[5],imageId=sys.argv[6]),open(sys.argv[1],'w'))
PY
   docker run -d --name pvp-bench-app --label pvpworld.role=linux-benchmark --network "$network" "${app_limits[@]}" --init --user "$uid" -v "$scripts:/bench:ro" -v "$run_dir:/runbench" "${env_db[@]}" -e NODE_ENV=development -e 'NODE_OPTIONS=--import /bench/instrument.mjs' -e BENCH_ALLOW_PROFILES=0 -e SAVE_FILE=/runbench/world.json -e WORLD_CACHE_DIR=/runbench/world-cache -e HOST=0.0.0.0 -e PORT=8770 -e PUBLIC_ORIGIN=http://127.0.0.1:18780 -e AI_PLAYERS=0 -e MAX_CONNECTIONS=100 -p 127.0.0.1:18780:8770 -p 127.0.0.1:18781:8771 "$image" >/dev/null
   for _ in $(seq 1 180); do curl --fail --silent http://127.0.0.1:18780/api/ready >/dev/null && break; sleep 1; done
   curl --fail --silent http://127.0.0.1:18780/api/ready >/dev/null
   docker inspect pvp-bench-app --format '{"image":"{{.Image}}","memory":{{.HostConfig.Memory}},"swap":{{.HostConfig.MemorySwap}},"nanoCPUs":{{.HostConfig.NanoCpus}}}' > "$out/evidence/$id-resources.json"
   # Snapshot host contention; probes also capture cgroup CPU, memory, PSI and GC during the run.
   { date -u; cat /proc/loadavg /proc/pressure/cpu /proc/pressure/memory; free -b; } > "$out/evidence/$id-host.txt"
   docker exec pvp-bench-db psql -U bench -d bench -Atc "SELECT row_to_json(d) FROM pg_stat_database d WHERE datname='bench'" > "$out/evidence/$id-db-before.json"
   docker run --rm --network host --memory 1g --user "$uid" -v "$out:/study" -v "$run_dir:/runmeta:ro" -e BENCH_DIR=/study -e RUN_METADATA=/runmeta/metadata.json -v "$scripts:/bench:ro" --entrypoint node "$image_a" /bench/driver.mjs | tee "$out/evidence/$id.log"
   docker exec pvp-bench-db psql -U bench -d bench -Atc "SELECT row_to_json(d) FROM pg_stat_database d WHERE datname='bench'" > "$out/evidence/$id-db-after.json"
   docker exec pvp-bench-db cat /sys/fs/cgroup/cpu.stat > "$out/evidence/$id-db-cpu.txt"
   docker logs pvp-bench-app > "$out/evidence/$id-server.log" 2>&1
   docker stats --no-stream pvp-bench-app pvp-bench-db > "$out/evidence/$id-stats.txt"
   docker rm -f -v pvp-bench-app pvp-bench-db >/dev/null
  done
 done
done
python3 "$scripts/summarize.py" "$out"
echo "Completed isolated study: $out. Never publish private/ (synthetic session tokens)."
