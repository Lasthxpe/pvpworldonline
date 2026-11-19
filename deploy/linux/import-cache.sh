#!/usr/bin/env bash
source "$(dirname "$0")/common.sh"
lock_deploy
[[ -z "$(dc ps -q game)" ]] || die 'Stop game before importing cache'
archive="$(realpath "${1:?world-cache.tar.gz}")"; expected="${2:?SHA256}"
[[ "$expected" =~ ^[a-f0-9]{64}$ && "$(sha256sum "$archive" | cut -d' ' -f1)" = "$expected" ]] || die 'Cache hash mismatch'
python3 - "$archive" <<'PY'
import tarfile,sys,pathlib
with tarfile.open(sys.argv[1]) as t:
    for m in t:
        if pathlib.PurePosixPath(m.name).is_absolute() or '..' in pathlib.PurePosixPath(m.name).parts or not(m.isfile() or m.isdir()):
            raise SystemExit('Unsafe cache archive')
PY
volume="${STACK_NAME}_world-cache"
[[ "${3:-}" = --empty-target ]] || die 'Explicit empty target confirmation required'
docker volume create "$volume" >/dev/null
docker run --rm --network none --user 0 -v "$volume:/cache" -v "$archive:/archive.tar.gz:ro" --entrypoint bash "pvpworld:$RELEASE" -c 'set -e; test -z "$(find /cache -mindepth 1 -print -quit)"; tar -xzf /archive.tar.gz -C /cache --no-same-owner; chown -R 1000:1000 /cache'
echo 'Verified cache restored into previously empty target; game remains stopped'
