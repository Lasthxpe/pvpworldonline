#!/usr/bin/env bash
# Native DAC regression, no game/server/database/profiling is started.
set -Eeuo pipefail
umask 077
[[ "$(uname -s)" = Linux && "$(id -u)" != 0 ]] || { echo 'Run natively as pvpdeploy on Ubuntu, without sudo'; exit 1; }
image="${1:?Pass immutable application image ID}"
[[ "$image" =~ ^sha256:[a-f0-9]{64}$ ]] || exit 1
scripts="$(cd "$(dirname "$0")" && pwd)"
token="$(python3 -c 'import secrets;print(secrets.token_hex(16))')"
name="pvp-bench-permissions-$token"
parent="$(mktemp -d /tmp/pvp-bench-permissions.XXXXXXXX)"; out="$parent/result"
python3 "$scripts/ownership.py" prepare "$out" "$scripts" controlled
cleanup() {
 local status=$? existing rid
 trap - EXIT INT TERM
 existing="$(docker ps -aq --no-trunc --filter "name=^/$name$" )" || return 1
 if [[ -n "$existing" ]]; then
  rid="$(docker inspect "$name" | python3 "$scripts/ownership.py" owned container "$name" "$token" "$out" "$image")" || return 1
  docker rm -f "$rid" >/dev/null || return 1
 fi
 echo "Permission evidence retained: $out"
 return "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
docker run --rm --name "$name" --label pvpworld.role=linux-benchmark --label "pvpworld.run=$token" --network none --read-only --memory 512m --group-add "$(id -g)" -e 'NODE_OPTIONS=--import /bench/identity.mjs' -e "BENCH_HOST_UID=$(id -u)" -e "BENCH_HOST_GID=$(id -g)" -v "$out/helpers:/bench:ro" -v "$out:/study" --entrypoint node "$image" /bench/access-check.mjs > "$out/evidence/native-permissions.json"
python3 - "$out" <<'PY'
import json,os,pathlib,sys
p=pathlib.Path(sys.argv[1]);r=json.loads((p/'evidence/native-permissions.json').read_text())
assert r['uid'] != os.getuid(), 'This test must exercise differing host/image UIDs'
assert r['uid'] != 0 and r['user']=='node' and r['codeReadable']
probe=p/r['hostReadableProbe'];assert json.loads(probe.read_text())['hostUID']==os.getuid()
s=probe.stat();assert s.st_uid==r['uid'] and s.st_gid==os.getgid() and s.st_mode&0o777==0o640
assert (p/'private').stat().st_uid==os.getuid()
print('PASS: host UID',os.getuid(),'image UID',r['uid'],'private image source readable; shared output readable by host')
PY
