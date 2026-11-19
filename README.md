# PvP World Online

Private game source, browser assets and deployment tooling.

## Runtime

* Node.js 24.22.3, pnpm 11.25.0, frozen `pnpm-lock.yaml`.
* PostgreSQL 17 for production. Keep the existing world identifier and the entire database when migrating.
* Runtime artwork, models, fonts and contested-area data are in this repository.
* **Required country data is transferred separately:** `assets/country/` contains files above GitHub's size limit. Install the approved artifact and verify it against `deploy/linux/country-manifest.json` before building. Do not generate replacement building IDs or substitute an arbitrary dataset.

## Deployment

Start with [the Ubuntu migration handbook](deploy/linux/MIGRATION.md), [infrastructure audit](deploy/linux/AUDIT.md) and [validation record](deploy/linux/VALIDATION.md).

`deploy/compose.yaml` remains the current Windows-hosted production configuration. `deploy/linux/` is the separate target deployment; it has not replaced the running game.

After installation/cutover, a reviewed private `origin/main` revision can be deployed from Windows with:

```powershell
.\deploy\linux\deploy-production.ps1 -Server pvp-server -Revision v1.0.1
```

## Development and testing

Install locked dependencies with `pnpm install --frozen-lockfile`, then use the existing `pnpm test` and focused test commands in `package.json`. Database tests and benchmarks must use isolated synthetic databases and accounts. Never point development tooling at the production database or reuse live provider settings in a development world.

Do not start the preserved Windows production world after the authoritative server has moved to Ubuntu. Use a separate development database/project and disabled live payment, Telegram and email integrations for local previews.

Keep `.env`, private configuration, uploaded-account data, dumps, backups, raw session-bearing reports and SSH keys outside Git. There is no public repository/push configured by the preparation task; the owner must approve and connect a private remote.

## Historical ownership repair

Normal startup needs no private US repair file. Fresh worlds and worlds already converted to US building geometry v2 skip evidence loading. Recovery of an unconverted legacy US world requires the verified original private evidence through `US_BUILDING_REPAIR_PLAN_FILE`; startup fails before ownership conversion if that input is missing or invalid. See [private repair recovery](deploy/PRIVATE-REPAIR.md). Never put real capture evidence in Git or an application image.

The optional original-asset importer uses `RMR_SAVED_CLIENT_DIR` or its first argument for an external saved-client directory. It records a portable provenance label, never the supplied workstation path. Existing runtime assets are already included.
