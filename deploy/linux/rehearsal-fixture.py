#!/usr/bin/env python3
"""Synthetic Docker CLI for rehearsal.test.sh. Never opens a Docker socket."""
import json
import os
import pathlib
import sys

sys.stdout.reconfigure(newline="\n")

root = pathlib.Path(os.environ["PVP_FIXTURE"])
case = os.environ.get("TEST_CASE", "ok")
a = sys.argv[1:]
statefile = root / "docker.json"
s = json.loads(statefile.read_text()) if statefile.exists() else {"volume": False, "container": False}
pg = "sha256:" + "d" * 64
app = "sha256:" + "c" * 64
cid = "e" * 64
revision = "b" * 40


def fail(message):
    print(message, file=sys.stderr)
    sys.exit(1)


def save():
    statefile.write_text(json.dumps(s))


def flag(key):
    return a[a.index(key) + 1]


# Save only structural command information, not credentials/URLs.
with (root / "commands.jsonl").open("a") as f:
    f.write(json.dumps([x if not ("PASSWORD=" in x or "DATABASE_URL=" in x) else "REDACTED" for x in a]) + "\n")
if any("pvpworld_postgres" in x for x in a) or "compose" in a or "prune" in a or "--env-file" in a:
    fail("Production access was attempted")
if a[:2] == ["image", "inspect"]:
    print(("f" * 40 if case == "image-mismatch" else revision) if "org.opencontainers" in a[-1] else (pg if a[2].startswith("postgres@") else app))
elif a[:2] == ["ps", "-aq"]:
    if case == "existing-name" and "-audit" not in a[-1]:
        print("f" * 64)
elif a[:2] == ["volume", "ls"]:
    if case == "existing-volume":
        print("foreign-volume")
elif a[:2] == ["volume", "create"]:
    s["volume"] = True
    s["volume_name"] = a[-1]
    s["token"] = next(x.split("=", 1)[1] for x in a if x.startswith("pvpworld.rehearsal="))
    save()
    print(a[-1])
elif a[:2] == ["volume", "inspect"]:
    if not s["volume"] or a[2] != s["volume_name"]:
        fail("Unknown fixture volume")
    print(json.dumps([{"Name": a[2], "Driver": "local", "Options": None, "Scope": "local", "Labels": {
        "pvpworld.role": "foreign" if case == "wrong-volume" else "backup-rehearsal", "pvpworld.rehearsal": s["token"]}}]))
elif a[0] == "create":
    assert "--network" in a and flag("--network") == "none"
    assert not any(x in a for x in ("--publish", "-p", "--privileged"))
    s["container"] = True
    s["name"] = flag("--name")
    save()
    print(cid)
elif a[0] == "inspect":
    if not s["container"]:
        fail("No fixture container")
    if "--format" in a:
        print(cid)
    else:
        print(json.dumps([{"Id": cid, "Name": "/" + s["name"], "Image": pg, "Config": {"Labels": {
            "pvpworld.role": "backup-rehearsal", "pvpworld.rehearsal": s["token"]}},
            "HostConfig": {"NetworkMode": "none", "PortBindings": {}, "Privileged": False, "Binds": None},
            "Mounts": [{"Type": "volume", "Name": "pvpworld_postgres" if case == "wrong-mount" else s["volume_name"],
                        "Destination": "/var/lib/postgresql/data", "RW": True}]}]))
elif a[0] == "start":
    assert a[1] == cid
elif a[0] == "exec":
    b = a[1:]
    if b[0] == "-i":
        b = b[1:]
    assert b[0] == cid and s["container"]
    command = b[1]
    if command == "pg_isready":
        if case == "not-ready":
            fail("Not ready")
    elif command == "postgres":
        print("postgres (PostgreSQL) " + ("18.1" if case == "wrong-version" else "17.12"))
    elif command == "pg_restore":
        contents = sys.stdin.buffer.read()
        if case == "restore-fail" or (case == "list-fail" and "--list" in b):
            fail("Injected restore failure")
        assert contents
    elif command == "pg_dump":
        if case == "dump-fail":
            fail("Injected dump failure")
        print("synthetic dump")
    elif command == "psql":
        if "pg_database_size" in b[-1]:
            print("1024")
        elif "schema_migrations" in b[-1]:
            print("synthetic-migration|checksum")
    elif command != "createdb":
        fail("Unexpected DB command")
elif a[0] == "run":
    assert flag("--entrypoint") == "node" and flag("--network") == "container:" + cid
    assert a[-2:] == [app, "/ops/db-audit.mjs"]
    print('{"synthetic":false}' if case == "audit-mismatch" else '{"synthetic":true}')
elif a[0] == "rm":
    assert a == ["rm", "-f", cid]
    if case == "cleanup-fail":
        fail("Injected cleanup failure")
    s["container"] = False
    save()
elif a[:2] == ["volume", "rm"]:
    assert not s["container"] and a[2] == s["volume_name"]
    s["volume"] = False
    save()
else:
    fail("Unexpected Docker command")
