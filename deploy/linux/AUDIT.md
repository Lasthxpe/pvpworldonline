# Infrastructure audit — 2026-11-19

## Observed source environment

* No Git repository/history/remotes existed in the project directory. Initialized `main`; no author identity configured, no commits/push/remote creation performed.
* Windows production uses `deploy/compose.yaml` plus `compose.override.yaml`. DB: PostgreSQL 17/bookworm. App: Node 24.22.3. Package manager pnpm 11.25.0, frozen lockfile. No version upgrade authorized or made.
* Active app image: `sha256:63d200f1ca7fb8e17745f8cc9bd331d695f5ccc0acfa925ea5986ed7b8f3a378`; preserved pre-optimization image also retained. Current application container not replaced.
* Production app UID is `node`; port 8770 inside Docker, Windows mapping loopback 8780. `/api/ready` checks store health; `/api/health` exposes runtime health. `/api/metrics` requires bearer token; development control endpoints are unavailable in production.
* Existing Compose contains a Caddy service exposing 80/443, but running ingress is a **Windows Cloudflared service**, token-based, not the Caddy service. Linux config intentionally does not start Caddy or expose 80/443.
* Existing PostgreSQL volume `deploy_postgres-data` and world cache volume `deploy_world-tile-cache`. New Linux names differ and are never attached to PC 1 production by these scripts.
* Existing backup container writes daily custom-format pg_dump to `deploy/backups`, retaining 30 days. It does not perform full restores, encryption, UUID mount guards or independent off-machine replication. New Linux backup implementation addresses these separately.

## Data that must survive

PostgreSQL contains 39 public tables and 19 checksum-tracked migration entries in the verified snapshot. Includes worlds/characters, all wallets (paid and bonus diamonds), gear, building ownership, world records/cartels/plantations, market listings, currency ledgers, receipts/idempotency, auth identities/sessions, messages/replies, referrals, Telegram linking/reward claims, analytics and **uploaded avatar bytes**. Avatars in production are in PostgreSQL, not an external uploads directory. Preserve the entire database rather than a handpicked table list.

`assets/country/` is required static data: 55,114 files, 1,581,251,194 bytes at preparation. `network.json` 272,110,285 bytes and `points.json` 110,516,021 bytes cannot be ordinary GitHub blobs. All country files are in the separately transferred artifact with committed per-file SHA256 manifest. Other runtime assets/contested datasets, sprites, 3D models, fonts and browser code remain in Git.

The Docker world cache includes streamed geographic data and historical ownership-repair archives. It is separately backed up; it is not a substitute for PostgreSQL. Local `data/` includes historical development JSON worlds and must stay private, not become the Linux production source of truth. Existing source/report backups are excluded from images/Git.

## Migration behavior and deployment implications

`backend/store.js` opens one authoritative writer via PostgreSQL advisory lock keyed by WORLD_ID. SQL migrations under `backend/migrations` have stored SHA256 checksums and individual transactions; edits to applied migrations are rejected. `.gitattributes` preserves these migration files as exact bytes (`-text`) because converting their Windows line endings would invalidate existing checksums. Deployment adds a host flock, checks for unknown/modified schema migrations, and performs explicit offline application of approved non-destructive additions. It does not add a competing migration framework.

Application startup also contains gameplay/state repair and initialization logic. An application rollback must assess JS state compatibility, not just SQL. Failed deployments with pending schema changes are never automatically reversed. Schema-incompatible recovery requires a separately reviewed snapshot/state reconciliation, especially for financial records.

Shutdown handles SIGTERM, stops work, drains runtime and closes the database. Linux Compose allows 90s grace; no forced kill is part of the routine workflow. Backups use PostgreSQL MVCC snapshots and do not stop PC 1. A final cutover export requires the game writer to be stopped first.

## Windows dependencies removed from target workflow

Docker Desktop executable path and legacy Windows deploy paths remain only in PC 1 PowerShell export helpers. Native server scripts use Docker Engine/Compose, Bash, flock, OpenSSH, systemd, findmnt, age and python3. No WSL, GPU, Windows filesystem paths or Docker Desktop are required by the target runtime. HDD mount selection and fstab edits remain manual.

Current Cloudflare token is embedded in Windows service configuration: full service arguments were **not printed**. The restricted backup includes this service configuration in `private/cloudflared-service.json` in addition to container configuration. Recover the token privately from this backup or Cloudflare for cutover and store it as the Linux token file. Google/Telegram/NOWPayments settings must be copied from the actual container as well as checked against `.env`; the export helper records both privately. Keep original domain/origin/cookie behavior and existing callback URLs.

## Git / secret review

Pattern and exact-known-current-secret scans report paths/rules only, never values. No earlier Git history exists to remediate. `.gitignore` excludes private env, dumps, runtime worlds, reports containing session tokens, backups, legal drafts and generated country artifacts. `.gitattributes` enforces LF for Linux scripts. Linux Dockerfile-specific ignore excludes private material while retaining runtime PNG/artwork (legacy root ignore omitted PNGs).

The root `.dockerignore` gained `.git` and private-file exclusions for safe future legacy builds; the running Windows Compose definitions, image and services were not changed. Unknown secrets can evade pattern matching: review the final staging list before the first private push. Do not rotate live credentials or rewrite history automatically.

## Boundaries

First-commit cleanup follow-up: historical US capture evidence is now a private external artifact. See `deploy/PRIVATE-REPAIR.md`. Normal/converted worlds no longer read it; restored legacy ownership requires explicit, validated evidence before repair. The original records and workstation metadata were preserved in Git-ignored private storage. Personal importer paths were replaced with `RMR_SAVED_CLIENT_DIR` configuration and portable provenance labels.

No Ubuntu installation, disk edits, real balance changes, public DNS/tunnel changes, remote push, production restart or economic reset occurred. No claims of live PC 2 performance/capacity or provider callback verification are made. See VALIDATION.md for executed local checks and limitations.
