#!/usr/bin/env python3
"""Validate Docker identities before I/O/removal; never print inspected secrets."""
import json
import re
import sys
import os


def validate(kind, token, name, volume, image, records):
    if not re.fullmatch(r"[a-f0-9]{32}", token):
        return False
    if name != f"pvp-rehearsal-{token}":
        return False
    if not re.fullmatch(r"sha256:[a-f0-9]{64}", image):
        return False
    if not isinstance(records, list) or len(records) != 1:
        return False
    r = records[0]
    labels = r.get("Labels") if kind == "volume" else r.get("Config", {}).get("Labels")
    role = "backup-rehearsal-audit" if kind == "audit" else "backup-rehearsal"
    if not isinstance(labels, dict) or labels.get("pvpworld.role") != role or labels.get("pvpworld.rehearsal") != token:
        return False
    if kind == "audit":
        h = r.get("HostConfig", {})
        mounts = r.get("Mounts", [])
        return (re.fullmatch(r"[a-f0-9]{64}", r.get("Id", "")) is not None
                and re.fullmatch(r"[a-f0-9]{64}", volume) is not None
                and r.get("Name") == "/" + name + "-audit" and r.get("Image") == image
                and h.get("NetworkMode") == "container:" + volume
                and not h.get("PortBindings") and not h.get("Privileged")
                and r.get("Config", {}).get("Entrypoint") == ["node"]
                and r.get("Config", {}).get("Cmd") == ["/ops/db-audit.mjs"]
                and bool(os.environ.get("PVP_REHEARSAL_AUDIT_USER"))
                and r.get("Config", {}).get("User") == os.environ.get("PVP_REHEARSAL_AUDIT_USER")
                and len(mounts) == 1 and mounts[0].get("Type") == "bind"
                and mounts[0].get("Source") == os.environ.get("PVP_REHEARSAL_AUDIT_SOURCE")
                and mounts[0].get("Destination") == "/ops/db-audit.mjs"
                and mounts[0].get("RW") is False)
    if volume != name + "-postgres":
        return False
    if kind == "volume":
        return (r.get("Name") == volume and r.get("Driver") == "local"
                and not r.get("Options") and r.get("Scope") == "local")
    if kind != "container":
        return False
    h = r.get("HostConfig", {})
    mounts = r.get("Mounts", [])
    return (re.fullmatch(r"[a-f0-9]{64}", r.get("Id", "")) is not None
            and r.get("Name") == "/" + name and r.get("Image") == image
            and h.get("NetworkMode") == "none" and not h.get("PortBindings")
            and not h.get("Privileged") and not h.get("Binds")
            and len(mounts) == 1 and mounts[0].get("Type") == "volume"
            and mounts[0].get("Name") == volume
            and mounts[0].get("Destination") == "/var/lib/postgresql/data"
            and mounts[0].get("RW") is True)


if __name__ == "__main__":
    try:
        ok = validate(*sys.argv[1:], json.load(sys.stdin))
    except (ValueError, TypeError, KeyError, AttributeError, IndexError):
        ok = False
    if not ok:
        print("Rehearsal identity is ambiguous; target left untouched.", file=sys.stderr)
    sys.exit(0 if ok else 1)
