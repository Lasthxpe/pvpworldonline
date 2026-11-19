#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
root="${PVP_ROOT:-/srv/pvpworld}"
archive="$(realpath "${1:?country.tar.gz}")"
expected="${2:?SHA256 from approved PC1 manifest}"
[[ "$expected" =~ ^[a-f0-9]{64}$ ]] || exit 1
[[ "$(sha256sum "$archive" | cut -d' ' -f1)" = "$expected" ]] || { echo 'SHA256 mismatch'; exit 1; }
mkdir -p "$root/shared"
[[ ! -e "$root/shared/assets-country" ]] || { echo 'Existing data retained; install a new version manually after review'; exit 1; }
# Reject archive path traversal, links, absolute paths and unexpected member types.
python3 - "$archive" "$root/shared/assets-country" <<'PY'
import sys,tarfile,pathlib
with tarfile.open(sys.argv[1]) as archive:
    for m in archive.getmembers():
        if pathlib.PurePosixPath(m.name).is_absolute() or '..' in pathlib.PurePosixPath(m.name).parts or not(m.isfile() or m.isdir()):
            raise SystemExit('Unsafe archive member')
    archive.extractall(sys.argv[2],filter='data')
PY
echo 'Country data extracted. Deployment will verify every file against the Git manifest.'
