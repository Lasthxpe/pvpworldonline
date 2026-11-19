# Linux migration preparation

Start with [the Russian step-by-step migration handbook](MIGRATION.md).

**PC 2 without HDD:** follow [the SSD-only checklist](SSD-ONLY.md) instead of
the HDD mounting instructions. The unsafe NTFS volume must stay untouched.

**No persistent database yet:** use [the isolated backup rehearsal](REHEARSAL.md).
Do not create the production database just to exercise backup.sh.

* [Current infrastructure audit](AUDIT.md)
* [Executed checks and remaining limitations](VALIDATION.md)
* [Complete file inventory](FILES.md)

This directory is a separate deployment. Do not replace the running Windows Compose stack with it.
The public tunnel is opt-in (`public` profile); the authoritative game requires explicit cutover approval.

The operator's next steps: configure private settings and an explicit backup mode
(HDD or temporary SSD staging with verified PC 1 copies), rehearse encrypted restore,
check backup readiness and capacity, then authorize cutover separately.

No secrets belong in this directory. Keep actual settings under `/srv/pvpworld/config` on the server.
