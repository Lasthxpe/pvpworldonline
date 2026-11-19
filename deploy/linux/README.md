# Linux migration preparation

Start with [the Russian step-by-step migration handbook](MIGRATION.md).

* [Current infrastructure audit](AUDIT.md)
* [Executed checks and remaining limitations](VALIDATION.md)
* [Complete file inventory](FILES.md)

This directory is a separate deployment. Do not replace the running Windows Compose stack with it.
The public tunnel is opt-in (`public` profile); the authoritative game requires explicit cutover approval.

The operator's next steps: back up PC 2 → install Ubuntu on SSD while preserving HDD → establish SSH → create the approved private Git remote → configure private settings and HDD backups → rehearse restore and run isolated benchmarks → authorize cutover separately.

No secrets belong in this directory. Keep actual settings under `/srv/pvpworld/config` on the server.
