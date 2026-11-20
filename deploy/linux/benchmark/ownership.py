#!/usr/bin/env python3
"""Fresh benchmark workspace and nonce-bound Docker cleanup, never production."""
import json
import os
import pathlib
import re
import shutil
import stat
import sys


def prepare(output, scripts, mode):
    if mode not in ('controlled', 'capacity'):
        raise ValueError('Invalid benchmark mode')
    uid, gid = os.getuid(), os.getgid()
    if uid == 0 or gid == 0:
        raise ValueError('Run as the non-root deployment user, without sudo')
    out = pathlib.Path(output)
    if not out.is_absolute() or out.exists() or out.is_symlink():
        raise ValueError('Choose a NEW absolute benchmark output directory; evidence is never reused')
    out.parent.mkdir(parents=True, exist_ok=True)
    out.mkdir(mode=0o700)
    for directory in [out, out / 'private', out / 'evidence', out / 'helpers']:
        if directory != out:
            directory.mkdir(mode=0o700)
        os.chown(directory, uid, gid)
        os.chmod(directory, 0o2750 if directory == out / 'helpers' else 0o2770)
    for src in pathlib.Path(scripts).iterdir():
        if src.suffix in ('.mjs', '.py', '.json') and src.is_file() and not src.is_symlink():
            dest = out / 'helpers' / src.name
            shutil.copyfile(src, dest)
            os.chown(dest, uid, gid)
            os.chmod(dest, 0o640)
    shutil.copyfile(pathlib.Path(scripts) / (mode + '.json'), out / 'config.json')
    os.chown(out / 'config.json', uid, gid)
    os.chmod(out / 'config.json', 0o640)


def owned(records, kind, name, token, output, images):
    if not re.fullmatch(r'[a-f0-9]{32}', token) or len(records) != 1:
        raise ValueError('Ambiguous benchmark identity')
    r = records[0]
    labels = r.get('Labels', {}) if kind == 'network' else r.get('Config', {}).get('Labels', {})
    if labels.get('pvpworld.role') != 'linux-benchmark' or labels.get('pvpworld.run') != token:
        raise ValueError('Foreign resource: cleanup refused')
    rid = r.get('Id', '')
    if not re.fullmatch(r'[a-f0-9]{64}', rid):
        raise ValueError('Invalid immutable resource ID')
    if kind == 'network':
        if name != 'pvp-bench-isolated' or r.get('Name') != name:
            raise ValueError('Unexpected network')
        return rid
    if (name not in ('pvp-bench-app', 'pvp-bench-db', 'pvp-bench-tool', 'pvp-bench-permissions-' + token)
            or r.get('Name') != '/' + name or r.get('Image') not in images):
        raise ValueError('Unexpected benchmark container')
    if len(images) == 3 and r.get('Image') not in (images[-1:] if name == 'pvp-bench-db' else images[:2]):
        raise ValueError('Container image does not match its benchmark role')
    h = r.get('HostConfig', {})
    if h.get('Privileged') or h.get('NetworkMode') not in ('none', 'host', 'pvp-bench-isolated'):
        raise ValueError('Unexpected container privileges/network')
    mounts = r.get('Mounts', [])
    if name == 'pvp-bench-db':
        if len(mounts) != 1 or mounts[0].get('Type') != 'volume' or not re.fullmatch(r'[a-f0-9]{64}', mounts[0].get('Name', '')) or mounts[0].get('Destination') != '/var/lib/postgresql/data':
            raise ValueError('DB cleanup requires its disposable anonymous PostgreSQL 17 volume')
    else:
        for mount in mounts:
            src = mount.get('Source', '')
            if mount.get('Type') != 'bind' or not (src == output or src.startswith(output + '/')):
                raise ValueError('Mount outside this fresh benchmark workspace')
    return rid


if __name__ == '__main__':
    try:
        if sys.argv[1] == 'prepare':
            prepare(*sys.argv[2:])
        elif sys.argv[1] == 'owned':
            kind, name, token, output, *images = sys.argv[2:]
            print(owned(json.load(sys.stdin), kind, name, token, output, images))
        else:
            raise ValueError('Unknown operation')
    except (ValueError, OSError, KeyError, TypeError) as e:
        print('Benchmark permission/cleanup check failed: ' + str(e), file=sys.stderr)
        sys.exit(1)
