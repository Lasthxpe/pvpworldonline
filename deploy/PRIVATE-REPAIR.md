# Private historical US ownership repair

This is recovery tooling for the old US rendering-batch ownership format. It is not a gameplay feature, a database reset, or a normal startup dependency.

## Normal operation

`usBuildingGeometryVersion === 2` makes the existing converter a no-op. Fresh worlds and worlds with no legacy `us-omt-*` US ownership also need no evidence. The new loader does not read any configured file in these cases. No fabricated capture entries are supplied.

`server.js` loads evidence only before converting legacy US ownership. Missing, unreadable, malformed or empty evidence stops that startup before ownership settlement/conversion is committed. The existing geometry verification, account balances, refund/archive rules, crew, XP and ownership conversion algorithm remain unchanged when verified original evidence is supplied. The converter still verifies owner, capture timestamp and geometry hash against the world being restored; a filename alone does not prove a match.

`backend/repairs/us-building-v2-plan.example.json` describes an empty, sanitized structure. It contains no real or invented captures and **cannot authorize a legacy-world repair**. Do not use it in place of missing historical proof.

## Original records

All 27 original records were preserved byte-for-byte in the Git-ignored `data/private/repairs/us-building-v2-plan.json`. An untouched original and the pre-cleanup provenance/docs are archived in a timestamped `data/private/first-commit-originals-*` directory with restricted Windows ACLs. A private preservation manifest is in the local cleanup report. These inputs are deliberately absent from a Git clone.

Do not delete the original records, remove capture evidence to force a repair, or expose these files through public assets. Keep the existing protected project/database backups as well.

## Windows development or isolated recovery

Leave `US_BUILDING_REPAIR_PLAN_FILE` unset for a normal fresh development world. If an authorized **isolated legacy recovery** genuinely requires the original input, run from the project root:

```powershell
$env:US_BUILDING_REPAIR_PLAN_FILE = (Resolve-Path '.\data\private\repairs\us-building-v2-plan.json').Path
# Set SAVE_FILE/DATABASE_URL to the approved isolated recovery target, then start.
```

A relative Node input path resolves against the project root, so the working directory of a service does not change its meaning. The Windows Compose setup mounts `data/private/repairs` read-only at `/run/pvpworld-repairs`; its optional private `.env` setting is:

```text
US_BUILDING_REPAIR_PLAN_FILE=/run/pvpworld-repairs/us-building-v2-plan.json
```

Editing a setting does not authorize a live repair or a production restart. This preparation task performed neither.

## Ubuntu deployment

The default is an empty environment setting. For an explicitly approved legacy restore, transfer the verified original privately through SSH into `/srv/pvpworld/config/repairs/us-building-v2-plan.json` and compare its SHA256 with the protected source manifest. Never paste its contents into chat or Git.

The `config` parent stays mode 700, owned by the deployment user. Its `repairs` child uses mode 755 and this file uses mode 644 so the unprivileged container UID can read the specifically mounted directory. Other host users cannot traverse the private parent. Compose mounts only this dedicated repair directory read-only at `/run/pvpworld-repairs`.

Set the container path above in private `runtime.env` only when needed. Deployment's schema preflight reads the restored world's version/legacy-presence flags and validates the private file before stopping/replacing the old application or applying SQL migrations. It prints only a status, never records. Standalone `preflight.sh` also performs this check when a built release and database are available.

The standard private repair filename is included in encrypted scheduled backups when present. If you choose a different external path or filename, arrange a separate encrypted backup of that original input. On recovery, restore it to the dedicated private directory before starting an unconverted legacy world.

The Windows snapshot export also preserves the standard private file when present, inside its ACL-protected output and SHA256 inventory. `transfer-snapshot.ps1` transfers the database/cache, while this private evidence is copied separately through SSH into the protected server configuration directory when a legacy recovery needs it.

Already-converted worlds start successfully with no private file, including after cloning the repository on a different computer. The runtime and Git do not depend on any personal workstation path.
