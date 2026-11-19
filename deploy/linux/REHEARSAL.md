# Isolated encrypted backup and recovery rehearsal

PC 1 remains authoritative. PC 2 needs **no normal Compose database**, production
volume, game or tunnel for this procedure. The unsafe HDD stays unmounted and
untouched. Commands below are operator instructions; no remote deployment or
cutover has been performed by preparing these files.

## What the command does

`rehearse-backup.sh --isolated-rehearsal` requires a source dump, its independently
verified SHA256, an exact application image and the expected audit from that SAME
snapshot's earlier successful isolated restore. It checks SSD space first.

It creates only a random, explicit `pvp-rehearsal-<32 hex>` PostgreSQL container
and `pvp-rehearsal-<32 hex>-postgres` volume with matching ownership labels. The
configured PostgreSQL image must be digest-pinned, locally available and report
version 17. The database has no network access, published ports or restart policy.
It restores into database `rehearsal` using fresh, disposable credentials.

The existing application image is used **only** with entrypoint `node` and the
read-only `/ops/db-audit.mjs` pg client, sharing the isolated database's network
namespace. It receives no runtime.env/provider credentials and NODE_OPTIONS is
cleared. The audit runs with the calling host UID/GID so private control files
remain readable without relaxing their permissions. No server, migrations,
simulation, payments or tunnel are started.
The restored audit must match the independent expected audit byte-for-byte.

The shared `backup-archive.sh` writer (also called by normal `backup.sh`) produces
the actual custom pg_dump, verifies its TOC, hashes every file, creates the tar,
age-encrypts it and verifies its ciphertext checksum. The archive includes:

* database.dump, runtime.env, manifest.txt;
* optional existing tunnel token/private repair evidence, encrypted as before;
* audit.json and migrations.txt for verifying the return restore.

The source dump/config are read/copied, never overwritten. The original snapshot
hash is checked again. No retention runs and no existing archive is pruned.
Completed pairs live under `/srv/pvpworld/backups-ssd/rehearsals/`, mode 700.
The writer cleans its private temporary plaintext on ordinary failure/termination.

Before database access and destructive cleanup, the command validates exact image,
container name, token labels, network, mount type/name and destination. It removes
only its immutable container ID and its validated named volume, never `rm -v`,
`prune`, Compose or `pvpworld_postgres`. A residual audit helper also needs validated
identity before removal. A failed cleanup exits nonzero; ambiguous targets are
retained for inspection, not forcibly deleted. SIGKILL/power loss cannot run a trap.

Rehearsal copies use `copy-backups.ps1 -Rehearsal`. Its acknowledgement goes to
`state/rehearsal-offsite-backup.receipt`, **never** the production receipt. This
exercise intentionally does not unlock production backup readiness or deployment.

## Prerequisites

* Ubuntu 24.04, Docker Engine already running, Docker access as pvpdeploy; do not
  start Docker on PC 1 just for this procedure.
* Existing private runtime.env mode 600, correct owner; SSD staging configured,
  real age public recipient and pinned PostgreSQL 17 image already available.
* Docker data/volumes and PVP_ROOT are on the SSD under the existing default
  `/var/lib/docker` layout. The 20 GiB reserve is retained; the initial budget is
  12 times compressed snapshot size plus reserve, followed by another check using
  actual restored database size. These estimates do not guarantee compression
  ratios or prevent unrelated processes consuming space; any I/O failure must fail.
* age, python3, openssl, flock and standard GNU tools on PC 2; age, OpenSSH and tar
  on PC 1. The age identity stays on PC 1/offline storage, not PC 2.
* Source dump owned by pvpdeploy, mode 400 or 600, in a private directory. If the
  original has different permissions, create a separately verified private input
  copy rather than changing the original. Expected audit is from the same snapshot.
* Locally available application image
  `pvpworld:80b0647294b96223bc2c9b3fcee94b2eb05ce84b`, with matching OCI revision label.

## 1. Install only reviewed rehearsal controls on PC 2

Retrieve the reviewed files using your approved private workflow. These commands
assume the updated checkout is the working directory and you are pvpdeploy:

```bash
install -m 700 deploy/linux/{rehearse-backup.sh,backup-archive.sh,ack-backup.sh,backup-storage.sh} /srv/pvpworld/control/
install -m 600 deploy/linux/rehearsal-identity.py /srv/pvpworld/control/
```

Keep existing common.sh/db-audit.mjs in control. No runtime.env, release.env,
authority marker, Compose file or timer is changed. `backup.sh` can remain the
already installed normal-production version for this exercise: the new command
directly calls the shared archive writer. A later reviewed installation of the
updated backup.sh must install backup-archive.sh alongside it.

On PC 1, use updated copy-backups.ps1 and verify-backup.ps1 from this same reviewed
checkout. Do not publish private snapshots/config or change any provider settings.

## 2. Record inventory and rehearse on PC 2

Read-only inventory (no game/DB creation by Compose):

```bash
docker ps -a --format '{{.ID}} {{.Names}}'
docker volume ls --format '{{.Name}}'
df -h /srv/pvpworld /var/lib/docker
```

Set the three input variables to your ACTUAL existing paths and the SHA256 from
the preserved verified manifest. The example paths below are placeholders, not
new files to fabricate. Do not replace the trusted SHA256 with a freshly computed
hash of an unverified file.

```bash
SNAPSHOT=/srv/pvpworld/staging/verified/database.dump
SNAPSHOT_SHA256=REPLACE_WITH_VERIFIED_64_LOWERCASE_HEX
EXPECTED_AUDIT=/srv/pvpworld/state/EXISTING_RESTORE_RESULT/audit.json
APP_IMAGE=pvpworld:80b0647294b96223bc2c9b3fcee94b2eb05ce84b
bash /srv/pvpworld/control/rehearse-backup.sh --isolated-rehearsal "$SNAPSHOT" "$SNAPSHOT_SHA256" "$APP_IMAGE" "$EXPECTED_AUDIT"
```

Require exit status zero AND the final resource-cleanup confirmation. Copy the
completed pair path printed by the command. A small private `state/rehearsals/TOKEN/`
directory retains image IDs, source hash, archive filename and restore diagnostics;
successful audit/migration plaintext is removed after being encrypted. Compare the
Docker inventory again: no production volume or persistent container should exist.

Do not run normal backup.sh, deploy.sh, import-final.sh, production preflight, or
enable timers/game/tunnel to make this rehearsal work. Production readiness will
correctly remain blocked until a real final-state production backup exists later.

## 3. Copy and verify on PC 1

PowerShell 5.1, from the updated repository. Replace SSH alias and key location
with your actual values; key and destination must be on PC 1's independent disk:

```powershell
$copies = Join-Path $env:USERPROFILE 'PvP-Rehearsal-Backups'
$identity = Join-Path $env:USERPROFILE 'PvP-Keys\backup.agekey'
.\deploy\linux\copy-backups.ps1 -Server pvp-server -Destination $copies -RemoteDirectory /srv/pvpworld/backups-ssd/rehearsals -IdentityFile $identity -Rehearsal
```

The script pulls the newest completed pair and retains prior PC 1 copies. It
verifies ciphertext SHA256, decrypts using the local identity, rejects unsafe tar
members and checks all internal hashes before acknowledging the rehearsal only.
No PC 1 production container/database is contacted or changed. No private key leaves
PC 1. Keep an independent/offline identity copy and the encrypted evidence.

## 4. Export only verified recovery data on PC 1

Use a NEW directory; the verifier refuses to overwrite an existing directory:

```powershell
$archive = Get-ChildItem -LiteralPath $copies -Filter '*-rehearsal.tar.age' | Sort-Object Name -Descending | Select-Object -First 1
if (!$archive) { throw 'No copied rehearsal archive' }
$recovery = Join-Path $env:USERPROFILE ('PvP-Rehearsal-Recovery-' + [Guid]::NewGuid().ToString('N'))
.\deploy\linux\verify-backup.ps1 -Archive $archive.FullName -Checksum ($archive.FullName + '.sha256') -IdentityFile $identity -RecoveryDirectory $recovery
$returnHash = (Get-FileHash -LiteralPath (Join-Path $recovery 'database.dump') -Algorithm SHA256).Hash.ToLowerInvariant()
```

This repeats decryption/integrity checks and exports only database.dump, audit.json
and migrations.txt under a restricted ACL. It never exports runtime.env, tunnel
token or age key. Do not use PowerShell binary pipelines/redirection for the dump.

Prepare a NEW receiving directory on PC 2, then SCP the two required recovery files.
If `rehearsal-return` already exists, choose a new explicit suffix rather than
overwriting it:

```powershell
ssh pvp-server 'umask 077; mkdir -m 700 /srv/pvpworld/staging/rehearsal-return'
if ($LASTEXITCODE -ne 0) { throw 'Receiving directory was not created' }
scp (Join-Path $recovery 'database.dump') (Join-Path $recovery 'audit.json') pvp-server:/srv/pvpworld/staging/rehearsal-return/
if ($LASTEXITCODE -ne 0) { throw 'Recovery transfer failed' }
ssh pvp-server 'chmod 600 /srv/pvpworld/staging/rehearsal-return/database.dump /srv/pvpworld/staging/rehearsal-return/audit.json'
if ($LASTEXITCODE -ne 0) { throw 'Recovery permissions failed' }
$returnHash
```

The displayed hash is the return dump checksum, not a secret. Transfer it through
your trusted SSH/session workflow. Only NEW return copies get chmod; originals and
existing private settings are unchanged.

## 5. Restore the PC 1 copy again, in isolation on PC 2

Use the displayed return hash. Running the SAME command on the recovered dump
performs the second full restore/audit and writes a second encrypted evidence pair:

```bash
RETURN_SHA256=REPLACE_WITH_RETURN_DUMP_HASH_FROM_PC1
bash /srv/pvpworld/control/rehearse-backup.sh --isolated-rehearsal /srv/pvpworld/staging/rehearsal-return/database.dump "$RETURN_SHA256" pvpworld:80b0647294b96223bc2c9b3fcee94b2eb05ce84b /srv/pvpworld/staging/rehearsal-return/audit.json
docker ps -a --format '{{.ID}} {{.Names}}'
docker volume ls --format '{{.Name}}'
```

Success means the expected audit, all table fingerprints, world/wallet totals and
migration checksums match again, the command exits zero and the disposable resources
are gone. Retain both encrypted pairs and the private evidence summaries. The source
snapshot, PC 1 production and future production volume remain unchanged.

After verifying and recording success, remove only the individually identified
NEW plaintext recovery copies through your normal private-file cleanup procedure.
Never delete the original snapshot or private identity. No automatic retention or
broad deletion is added for rehearsal evidence.

## Failures and remaining requirements

* No input/missing image/wrong hash/low space: fail before creating PostgreSQL.
* Restore/audit/dump/encryption failure: nonzero, no false completed archive,
  owned resources removed when identities are valid.
* Cleanup/identity failure: nonzero; owned or ambiguous resources may remain. Record
  the exact printed name/token and inspect labels/image/mounts. Do not run prune,
  delete guessed names or issue an unreviewed manual cleanup against a production
  volume. In a power-loss case, `.working-*` can contain private plaintext.
* A cleanup failure after successful encryption retains completed encrypted evidence;
  it does not make the overall rehearsal successful.
* Linux-native checks, actual snapshot round-trip, real PC 1 SSH/key availability
  and sufficient SSD/PC 1 capacity still have to be demonstrated on those machines.
  A prepared script or a successful fixture run is not an executed end-to-end proof.
* This rehearsal does not authorize migration, timers, production DB import,
  authority approval or Cloudflare cutover. PC 1 stays authoritative throughout.

## Automated tests

On Linux with age and python3 installed, from the repository:

```bash
bash deploy/linux/rehearsal.test.sh
bash deploy/linux/backup.test.sh
```

On PC 1 with age/tar in PATH:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\deploy\linux\backup-copy.test.ps1
```

Fixtures simulate Docker/database/filesystem queries, exercise identity rejection
and cleanup failures, and use REAL age/tar/hash operations. They never connect to
a Docker socket or a real database. On Git Bash only, permission/flock checks are
mocked and explicitly reported; repeat natively on Ubuntu before using real inputs.
