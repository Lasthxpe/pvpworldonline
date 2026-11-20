# Local validation — 19 November 2026

## Passed on PC 1

| Check | Result |
|---|---|
| Fresh source/config/data backup | SHA256 inventory; separate restricted private directory |
| Consistent PostgreSQL custom dump | `pg_dump -Fc`; TOC inspection; full isolated `pg_restore --exit-on-error` |
| Restored database | 39 tables, 19 migration records; read-only table counts/fingerprints and wallet aggregates recorded privately |
| Preserved application | Current image exported; source deployment config, schema, cache and Windows tunnel configuration preserved |
| SQL migration portability | All 19 live checksums match source; Git filters leave their raw bytes unchanged |
| Geographic artifact | 55,114 files / 1,581,251,194 uncompressed bytes; archive extracted in isolated volume and every SHA256 verified |
| Linux Compose | Configuration parsed; separate synthetic PostgreSQL/game stack started successfully |
| Exact official Node base | Node 24.22.3 resolved by digest and executed; clean Linux Dockerfile build succeeded with frozen pnpm lockfile |
| Application identity | Synthetic image OCI revision label and `/app/REVISION` use the test revision, not an invented Git release |
| Synthetic command smoke | One active client, 1s warmup + 15s smoke; deterministic workload matched, ACK received, no command errors/timeouts/disconnects |
| Container recreation | Synthetic PostgreSQL volume retained; player row count preserved across application replacement |
| Schema failure guards | Missing configured WORLD_ID and deliberately corrupted synthetic migration checksum both rejected |
| Optional diagnostics | In-container observer served tick/GC/memory samples; one-off preflight commands disable preloads |
| Shell safety tests | 9 rejection/concurrency tests: authority, permissions, revision, final-import gate, absent HDD, overlapping deployment, invalid benchmark mode/size/mutable image |
| Node operator-tool tests | 3 tests: changed/extra geographic files rejected; known-secret detection without revealing value; unique safe template keys |
| Syntax | Bash scripts, JavaScript modules and PowerShell helper parsers passed |
| Source credential scan | No detected pattern or exact-current-secret matches in the Git candidate set; container env and private tunnel settings used only as local comparisons |
| Build privacy | Tested image lacks source `.env`, Git history, reports, backups and historical development world data |
| Cloudflare connector | Pinned cloudflared 2026.11.1 executed with network disabled; `--token-file` supported; no token supplied or connector started |
| Live production | Same game container, image and start time; healthy; Windows Cloudflared remains running |

The smoke image uses the all-zero revision **only as an isolated test marker**. No actual Git release has been created or deployed. The live game still uses its original image. Docker resources created for restoration/smoke/artifact extraction were isolated and removed; the two preparation images remain available for inspection.

The first operator-tool tests exposed a CommonJS pg import mismatch and a preload keeping a one-off schema process alive. Both were corrected before passing checks. These failures did not affect the production database or game.

## Not yet verified

* Running bootstrap on a real Ubuntu installation, reboot recovery, LAN/SSH and read-only GitHub credentials.
* An end-to-end remote deployment/rollback from an approved private Git revision. There is no supplied remote or configured Git author identity, so no initial commit/push was invented.
* Actual HDD UUID/filesystem/write behavior and NTFS permissions on PC 2; no partition/mount changes were made.
* End-to-end age encryption/decryption, systemd scheduling and independent off-machine backup retrieval on PC 2. Mount/argument/permission guards were tested without host disk access.
* Native Linux 1/10/20/25/30-player repeated measurements or optional 50/100-player stress. Configurations and portable drivers are prepared; a one-player smoke is **not capacity evidence**.
* Public Cloudflare ingress, production authentication redirects, real payment/Telegram provider callbacks and the final cutover.

Pattern scanning is not a guarantee that every unknown secret is absent. Review the initial Git staging list before the first PRIVATE push. Existing migration history must never be normalized/reformatted.

## Local evidence

`backups/linux-preparation-20261119/manifest.json` and `restore-verification.json` record the protected backup. The full restored financial audit stays in `private/restored-audit.json`.

`reports/linux-preparation-20261119/` contains the sanitized preparation report and inventory. Raw synthetic smoke logs/credentials are under the workspace `work/linux-smoke/` and `work/linux-validation/`, outside the Git project. Neither raw credentials nor real-player records are included in the preparation ZIP.

Follow [MIGRATION.md](MIGRATION.md) for the remaining physical setup and cutover steps.

## First-commit cleanup follow-up

The separate cleanup report under `reports/first-commit-ready-20261119/` records the newer security/startup checks. The historical private US repair artifact is optional for fresh/converted worlds and explicitly configured for legacy recovery; see [PRIVATE-REPAIR.md](../PRIVATE-REPAIR.md). Earlier preparation evidence above describes the original snapshot, before that cleanup. Production was not redeployed.

## SSD-only backup adaptation — 20 November 2026

See [SSD-ONLY.md](SSD-ONLY.md) for the current no-HDD cutover prerequisites.
The earlier Windows-host preparation results above are historical, not evidence
that these new controls have already been installed on PC 2.

Executed locally for this change:

* 18 backup fixture cases passed: absent/wrong/read-only volumes, explicit mode
  and path guards, insufficient space, injected ENOSPC/dump/restore-list/tar/age/
  publish failures, no pruning on failure, actual age round-trip and full manifest,
  acknowledged/stale/tampered recovery points, and original HDD-mode compatibility.
* 8 PC 1 verification/copy cases passed under Windows PowerShell 5.1: real age
  decryption, ciphertext/internal hashes, wrong key, mocked SSH/SCP success/failure,
  empty remote list, no false acknowledgement and temporary-file cleanup.
* 3 deployment tooling tests passed; all Linux shell files passed bash syntax;
  all deployment PowerShell files parsed; Git whitespace/source-secret checks passed.
* All 19 PostgreSQL migration files remain byte-identical to HEAD.

Docker's Linux engine was already stopped. It was NOT started, because that could
restart existing production containers. Backup control-flow tests ran in Git Bash:
Linux file-mode checks and flock were mocked ONLY inside the test harness. Native
Linux permission/locking verification remains required on PC 2 (the same fixture
suite includes a real overlapping-deploy lock rejection when run on Linux).
Filesystem identity/free-space/DB commands were synthetic; encryption, decryption,
archive operations and hashes were real. No disk was actually filled. Hardware
I/O failures, real SSH, timers and PC 1 availability require operator verification.

No production database was queried or modified, no game started, no HDD was mounted
or changed, no Cloudflare route changed, and no migration/cutover was performed.
The new encrypted-backup -> PC 1 -> isolated full-restore proof remains a cutover
prerequisite, even though the earlier isolated PostgreSQL restore already passed.

## Disposable encrypted recovery rehearsal — 20 November 2026

[Operator commands and isolation contract](REHEARSAL.md).

Executed on synthetic local fixtures for this change:

* 15 orchestration cases: missing space, pre-existing names, wrong image revision,
  restore/readiness/version/audit/dump/TOC/encryption failures, foreign volume/mount,
  cleanup failure retaining encrypted evidence, and successful complete cleanup.
* 4 identity tests (with multiple unsafe-mutation subcases) reject production
  volumes, host bind redirection, wrong labels/images/networks and an audit helper
  configured to run server.js rather than the read-only audit.
* 18 existing normal-backup regression cases passed after extracting the shared
  archive writer; original SSD/HDD checks and failure/retention behavior remain.
* 11 Windows PowerShell 5.1 cases passed, including real age decrypt/hash checks,
  rehearsal-only acknowledgement, verified recovery export and overwrite refusal.
* 3 existing deployment-tool tests passed; shell syntax, PowerShell parsing and
  Git whitespace checks passed. All 19 SQL migration files remain byte-identical.

Docker/DB/storage/transport operations were simulated. age encryption, tar and
hashes were real. Git Bash explicitly mocked Linux mode/flock checks. The new
commands were NOT installed or executed on PC 2; actual PostgreSQL restoration,
Linux ownership/locking, SSH transfer and the full PC 2 -> PC 1 -> PC 2 proof still
require the operator run in REHEARSAL.md. No game, production database, HDD,
Cloudflare route, remote deployment, commit, push or cutover was changed.

Rehearsal evidence does not satisfy production off-machine backup readiness.

## Benchmark UID/GID correction — 20 November 2026

[Audit and corrected Ubuntu commands](benchmark/README.md).

The runner no longer overrides application/helper users with the host UID. It
retains image node identity, adds only the host GID for fresh setgid benchmark
paths, stages read-only helper copies, and probes image source readability plus
container-to-host output access before fingerprinting/seeding. All DB exec calls
use OS user postgres. Fixtures stream directly through stdout/stdin instead of
copying owner-restricted files into PostgreSQL /tmp.

Local validation:

* 7 ownership/cleanup regression tests passed (host 1001/image 1000 model, mode/group
  preparation, original source preservation, old evidence rejection, non-root
  execution and nonce/image/mount-bound cleanup).
* 5 complete Docker CLI fixture scenarios passed: matched A/B with alternating
  order and 25/100 cohorts, capacity/single image, fingerprint failure, driver
  exit-143 failure/cleanup and foreign-resource cleanup refusal. Docker and DAC
  were simulated; these are not performance measurements.
* 3 existing deployment-tool tests passed. Shell and Node syntax/Git whitespace
  checks passed. The production Dockerfile/application, workload JSON and existing
  fingerprint/rebase/driver/instrumentation code are unchanged after normal Git
  EOL filtering. All 19 SQL migrations are byte-identical.

The small permissions.test.sh native regression is provided for PC 2: default
non-root image user, different host/image UIDs, read-only image filesystem and no
network/game/database. It records mode-600 image source readability and verifies
host-group inheritance/host readability of container output. It was NOT executed
from this Windows workspace; Ubuntu native permissions and the next actual
benchmark remain the operator verification step. No production image was rebuilt,
no live configuration/database/HDD/Cloudflare changed, and nothing was committed,
pushed or deployed. Previous benchmark evidence is never reused or removed.
