# Temporary operation without an HDD — PC 2

Prepared 20 November 2026. **Conditionally safe: SSD staging + verified independent
PC 1 copies. SSD staging by itself is NOT an independent backup.**

The existing HDD contains personal files and has unsafe NTFS cached metadata.
Leave it unmounted. Do not mount read-write, run ntfsfix/chkdsk, clear hibernation,
format, repartition, or change its files. No step below needs the HDD or changes
Cloudflare routing. These are operator instructions, not actions already performed.

## What changes and what stays

* PostgreSQL still uses the existing `pvpworld_postgres` named Docker volume on
  the SSD. No volume name, application data location or Compose DB setting changes.
* `BACKUP_STORAGE_MODE=hdd` remains the default for existing installations. It
  still requires the correct mounted UUID on a filesystem separate from Docker.
  Missing/wrong/read-only HDD fails BEFORE directory creation or dump creation.
* Explicit `ssd-staging` allows only `/srv/pvpworld/backups-ssd` (or the matching
  configured PVP_ROOT). It checks the directory and Docker share the same
  filesystem, rejects symlinks/redirection, and never falls back to an HDD path.
* Both modes keep age encryption, structural pg_restore verification, ciphertext
  SHA256, and 30-day default retention. The internal manifest now hashes ALL
  archived files, including private configuration and optional repair evidence.
* In SSD mode, before dumping, free space must exceed four times the database
  size PLUS 20 GiB. This budgets dump, tar and encrypted output. Failed commands
  do not prune old backups. An interrupted publication without a checksum sidecar
  is incomplete and ignored by copying. EXIT/TERM cleanup removes temporary files;
  power loss/SIGKILL can leave private `.working-*` directories: review manually.
* PC 1 pulls the newest completed pair, verifies ciphertext, decrypts with its
  local key, and checks every internal hash. Previous PC 1 copies are never deleted.
  Only after success does it send a filename/hash acknowledgement over SSH.
* Preflight and real deployment require a verified PC 1 recovery point no more
  than 36 hours old. Re-copying an old backup cannot refresh its recovery-point age.
  A local backup still runs if PC 1 is unavailable, and prints a warning.
* Daily backup timer remains 03:30 UTC + up to ten minutes jitter. Its service now
  explicitly uses umask 0077. The extra hourly check timer reports missing/stale
  PC 1 verification as a failed unit; it does not stop the game or contact anyone.
  Journal failures are not push alerts: arrange someone to monitor them.

## 1. Install reviewed controls, without starting the game

The previously built application image at commit
`80b0647294b96223bc2c9b3fcee94b2eb05ce84b` does not contain these new controls.
Publish/retrieve the reviewed deployment-only update through your normal private
Git workflow first. Do not rebuild/redeploy the game merely to test backups.
From that reviewed checkout on PC 2, as pvpdeploy:

```bash
install -m 700 deploy/linux/{common.sh,backup-storage.sh,backup-archive.sh,backup.sh,ack-backup.sh,backup-readiness.sh,preflight.sh,deploy.sh} /srv/pvpworld/control/
install -m 600 deploy/linux/{pvpworld-backup.service,pvpworld-backup.timer,pvpworld-backup-check.service,pvpworld-backup-check.timer} /srv/pvpworld/control/
```

Install `backup.sh` and its required `backup-archive.sh` from the same reviewed
revision. For an existing server, hold `state/deploy.lock` while replacing controls,
preserve the previous files, and verify the installed bytes before running a backup.
The shared helper must be installed before `backup.sh`; do not overwrite an
unrecognized local control or change runtime settings to bypass validation.

Keep `compose.yaml`, `schema.mjs`, `restore.sh` and other existing control files.
No command here grants authority or starts the public game. Do not rerun bootstrap:
Ubuntu/Docker are already installed. Keep credentials out of Git and command output.

## 2. Confirm the SSD and choose the explicit mode

Read-only inspections on PC 2:

```bash
lsblk -o NAME,SIZE,FSTYPE,UUID,MOUNTPOINTS,MODEL
findmnt --target /srv/pvpworld
findmnt --target /var/lib/docker
docker info --format '{{.DockerRootDir}}'
docker volume inspect pvpworld_postgres --format '{{.Mountpoint}}'
df -h /srv/pvpworld /var/lib/docker
```

Confirm Docker data root and the PostgreSQL volume are on the SSD. If Docker has
a customized data root, resolve that before using these controls (they currently
expect `/var/lib/docker`). Do not move any live volume. With a different stack
name inspect that stack's `_postgres` volume instead. Confirm no HDD is mounted.

Edit `/srv/pvpworld/config/runtime.env` privately, retaining its other settings:

```dotenv
BACKUP_STORAGE_MODE=ssd-staging
BACKUP_DIR=/srv/pvpworld/backups-ssd
BACKUP_KEEP_DAYS=30
BACKUP_MIN_FREE_GIB=20
BACKUP_OFFSITE_MAX_HOURS=36
AGE_RECIPIENT=YOUR_REAL_AGE_PUBLIC_RECIPIENT
```

Replace the last value with the actual `age1...` recipient. Existing BACKUP_MOUNT
and BACKUP_UUID can remain for future HDD use; SSD mode ignores them. Keep env mode
600 and config directory mode 700. Never put the age private key on PC 2.

206 GiB currently free is a good starting point, not a capacity guarantee. Measure
one actual encrypted backup and expected growth. Budget retained local archives,
the database, cache, images and staging space. If 30 days cannot fit, arrange more
independent storage or a separately reviewed retention change; do not lower the
reserve or bypass checks. A full filesystem during a job still fails the job.
No script deliberately fills the real SSD to test this.

## 3. Produce a backup of the restored database, with game/tunnel stopped

**If the earlier restore was disposable and no persistent DB exists**, follow
[REHEARSAL.md](REHEARSAL.md) instead. It exercises the actual encrypted writer
against a labelled disposable PostgreSQL instance. Do not create the future
production volume or start a game to make the normal backup command below work.
Rehearsal receipts deliberately do not satisfy production backup readiness.

Use the already restored, stopped-for-game rehearsal setup. Do not run this
against an unintended stack. The backup script performs only SELECT and pg_dump;
it never starts a container or writes database records:

```bash
bash /srv/pvpworld/control/backup.sh manual
```

The expected initial warning is that no PC 1 receipt exists yet. A completed
`.tar.age` + `.tar.age.sha256` pair must be present, with no `.working-*` leftovers.
If the intended database container is stopped, do not start the game: first
separately arrange a database-only rehearsal under the existing migration plan.

## 4. Verify and retain an independent copy on PC 1

Install age from its official release on PC 1 and make `age`/`age-keygen` available
in PATH. Keep the private identity under a restricted Windows ACL and an additional
offline copy. Use your existing identity if already generated; do not replace it.
The game image needs no age key and PC 2 only needs the public recipient.

Run from the updated repository on PC 1 (Windows PowerShell 5.1 is supported):

```powershell
$copies = Join-Path $env:USERPROFILE 'PvP-Encrypted-Backups'
$identity = Join-Path $env:USERPROFILE 'PvP-Keys\backup.agekey'
.\deploy\linux\copy-backups.ps1 -Server pvp-server -Destination $copies -RemoteDirectory /srv/pvpworld/backups-ssd -IdentityFile $identity
```

`pvp-server` is the SSH alias for PC 2 with an already verified host key. Replace
it with your real alias. Test noninteractive SSH first; the script uses BatchMode
and will fail rather than silently skip transfer. Destination is on PC 1, not an
SSH-mounted PC 2 folder. It must have enough space and independent physical storage.
The identity is never uploaded. Do not use PowerShell binary redirection for dumps.

This copies the newest completed backup per run and retains previously downloaded
ones. It does not copy every historical remote archive. Old pre-update manifests
that do not hash configuration are intentionally not accepted: create a new backup.
After a crash inspect `.verify-*` for private decrypted files and `.incoming-*` for
incomplete transfers; do not upload these folders. Normal failures clean them up.

On PC 2, the read-only gate must now pass:

```bash
bash /srv/pvpworld/control/backup-readiness.sh
```

## 5. Prove restoration from the PC 1 copy

The previously successful PostgreSQL restore is valuable but does not prove this
new encrypted/off-machine path. Before cutover, decrypt ONE copied archive on
PC 1 using age `--output` into a directory protected for your Windows account and
SYSTEM (disable inherited permissions before decryption). Extract with `tar -xf`
into that same private directory. Verify database.dump against manifest.txt.
Transfer only that dump over SSH/SCP into the existing restricted PC 2 staging
directory, and check its SHA256 again there. Never paste decrypted settings or
keys into chat. Keep the encrypted original and offline identity.

Using that exact received dump/hash on PC 2, run the existing isolated tool:

```bash
bash /srv/pvpworld/control/restore.sh /srv/pvpworld/staging/pc1-check/database.dump ACTUAL_SHA256 --isolated-rehearsal /srv/pvpworld/staging/pc1-check/expected-audit.json
```

Use its real restricted path and hash. `expected-audit.json` must be the protected
audit from the SAME source snapshot, not an unrelated older world; the tool compares
it byte-for-byte with the restored audit. This creates only a disposable PostgreSQL
container with no network/public ingress and compares persisted migration/audit
data. It must pass with the same expected world and financial fingerprints. No
game process needs to run. Remove only the specifically verified private temporary
decryption/dump files after preserving the encrypted backup and audit result.

## 6. Schedule and monitor (operator action, not executed here)

On PC 2 install/enable the units AFTER one successful manual backup and PC 1 copy:

```bash
sudo install -m 644 /srv/pvpworld/control/pvpworld-backup{,-check}.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now pvpworld-backup.timer pvpworld-backup-check.timer
systemctl list-timers 'pvpworld-backup*'
systemctl --failed
journalctl -u pvpworld-backup.service -u pvpworld-backup-check.service --since today
```

Persistent timers may immediately catch up a missed run; game/tunnel remain stopped.
On PC 1, create an hourly Windows Task Scheduler task under the same account that
holds the key and SSH credentials. Run PowerShell with `-NoProfile -File` pointing
to `copy-backups.ps1` and the four arguments shown above (quote local paths).
Use an absolute script path from the checked-out repository. Prevent overlapping
task instances, retry failures, run a manual task test and inspect Last Run Result.
Do not put secrets in task arguments. Enable PC 1 availability/wake appropriate to
your setup; test it while signed out. Keep PC 1 powered and reachable. No task was
automatically registered by this change.

Daily backups mean up to roughly 24 hours of ordinary backup recovery-point loss;
the hourly pull can add up to an hour of off-machine lag. This is unchanged daily
backup frequency, not zero-loss replication. Missing/stale PC 1 copies block
preflight/deployment, not the running game. Monitor timer/task failures and free
space daily. Extra offline/off-site copies protect against shared-site loss.

## Final cutover prerequisites

Do not perform cutover until ALL are true:

1. Reviewed controls installed; correct stack and SSD volume inspected; unsafe HDD untouched.
2. New encrypted backup succeeds, PC 1 copy/decryption/all hashes succeed, age identity safely retained.
3. Full isolated restore FROM that PC 1 copy passes with expected world/audits/migrations.
4. Backup and hourly check timers and PC 1 scheduled pull actually tested; failure monitoring assigned.
5. Space/retention budget confirmed from actual sizes with the 20 GiB reserve.
6. `backup-readiness.sh` and existing `preflight.sh` pass. Provider/schema/private-repair checks remain in force.
7. Immediately before final cutover, follow the existing one-writer maintenance,
   final export/hash/import/audit and rollback plan. After final import and BEFORE
   enabling the game, create/copy/verify another backup of that FINAL state.
8. Separately authorize authority/Cloudflare cutover. This task did neither.

## Return to HDD mode later

Only after the personal-file/NTFS issue is resolved through separately authorized
disk maintenance, confirm its filesystem, safe writable mount and actual UUID.
Set BACKUP_STORAGE_MODE=hdd, restore the HDD BACKUP_DIR, BACKUP_MOUNT and UUID.
Make/copy/restore-test a fresh backup and rerun readiness/preflight. Same scripts,
PC 1 script (new RemoteDirectory), and timers work; SSD and PC 1 archives remain
untouched. Do not copy the HDD mounting commands from the original handbook now.

## Validation of this change

Run `bash deploy/linux/backup.test.sh` in a disposable Linux environment with age.
It uses synthetic command fixtures and real age encryption, never real Docker/DB.
Run `deploy/linux/backup-copy.test.ps1` on Windows with age and tar in PATH; SSH/SCP
are mocked. Native Linux permission/locking, real disk-full hardware, actual SSH,
systemd and the new encrypted full restore still require PC 2 verification.
