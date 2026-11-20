# Native Linux benchmark: image UID and host UID

For tick/broadcast/persistence profiling and matched instrumentation-overhead
calibration, see [DIAGNOSTICS.md](DIAGNOSTICS.md). Diagnostics are opt-in and do
not require rebuilding or changing the application image.

Run as **pvpdeploy, without sudo**. No production image rebuild or permission change
is needed. The observed host `1001:1001` / image `node 1000:1000` mismatch is supported.

## Execution and file-access audit

| Operation | Identity and file handling |
|---|---|
| Access/fingerprint helper | Image default non-root `node`; never host `--user`. Reads image-owned mode-600 code. Read-only staged helper copies. |
| Synthetic seeding and rebase | Same image default `node`, supplementary host GID only. Synthetic perf-linux DB guards unchanged. Writes only fresh benchmark bind mounts. |
| Benchmark application/workers | Image default `node`, same primary UID/GID as production; supplementary host group for the new workspace. Instrumentation, limits, AI=0, ports and workload unchanged. |
| Load driver | Image default `node`; host-network access to the benchmark loopback ports as before. Reads config/metadata through the shared group; writes benchmark evidence. |
| PostgreSQL container | Official pinned PostgreSQL 17 entrypoint initializes its own new anonymous synthetic volume as before. No production volume is mounted. |
| Every DB `docker exec` | Explicit OS user `postgres`; DB role `bench`. Readiness, dumps, restore, statistics and cgroup reads stay synthetic. |
| Fixture dump/restore | Streamed via stdout/stdin. No `/tmp/fixture.dump`, docker cp or root-owned copied dump. Host dump is mode 600, owned by pvpdeploy. SHA256 rechecked before each reset. |
| Host config/metadata | Host owned, mode 640. Parent directories setgid 2770, owned by host UID/GID. |
| Helpers from private checkout | Copied byte-for-byte into NEW `helpers/`, directory 2750/files 640; mounted read-only. Original checkout files/directories are not chmod/chowned. |
| Cleanup | Unique run-token labels plus immutable IDs, image and mount validation. Only the benchmark DB's anonymous volume can be removed. Foreign resources are retained; cleanup failure is nonzero. |

The extra `--group-add 1001` grants group access only to mounted benchmark paths;
it does **not** replace image UID 1000 or its primary GID 1000. It does not grant
root, change group membership on the host or relax `/app/server.js` permissions.
New workspace directories have no access for other users. Keep the deployment
group restricted to trusted operators. Synthetic clients.json is group-readable
(640) so the host can read retained fixture evidence. Game-generated files that
explicitly request 600, such as a development control token, remain node-only.
The benchmark-only identity preload verifies the non-root node user and applies
umask 007 to newly created output, so group access does not depend on Docker's
inherited umask. It never chmods/chowns existing source files; instrumentation
still loads immediately afterwards and its code is unchanged.

No runtime.env, production database, geographic source files or application code
is edited. Preserved images remain immutable. Config JSON, seed data, action mix,
time rebasing, normalized fixture checks, alternating A/B order, profiler settings,
CPU/memory limits, metrics and warmup/measurement windows retain their meaning.
Permission probes and ownership validation occur outside measurement windows.

## Corrected Ubuntu procedure

Use the reviewed updated checkout, including ownership.py/access-check.mjs. Do not
copy only run.sh. Do not use sudo, rebuild production images, `chmod -R`, `chown -R`
or change the production Dockerfile to make this benchmark work.

First resolve the existing image to its immutable ID (no container is started):

```bash
id
IMAGE_A="$(docker image inspect pvpworld:80b0647294b96223bc2c9b3fcee94b2eb05ce84b --format '{{.Id}}')"
bash deploy/linux/benchmark/permissions.test.sh "$IMAGE_A"
```

The small permission test starts only a Node file-access probe, with no network,
read-only image filesystem and no database/game. It requires differing host/image
UIDs so it actually exercises this regression. It verifies image source readability,
node UID != 0, host-owned directories, inherited host group and host-readable 640
container output. Evidence is retained under the printed fresh `/tmp` directory.
Rootless Docker/user-namespace remapping may require a separately reviewed mapping;
if the probe fails, stop instead of widening permissions.

Then use a small smoke run; default output is a NEW timestamp/nonce directory
under repository reports/:

```bash
bash deploy/linux/benchmark/run.sh controlled "1" 1 "$IMAGE_A"
```

It still uses the normal warmup/measurement windows. Review image-*-access.json,
image fingerprints, fixture hash, workload matching, errors and summary.json.
For the requested matched comparison use the preserved second image ID:

```bash
IMAGE_B=sha256:REPLACE_WITH_PRESERVED_COMPARISON_IMAGE_ID
bash deploy/linux/benchmark/permissions.test.sh "$IMAGE_B"
bash deploy/linux/benchmark/run.sh controlled "25 100" 5 "$IMAGE_A" "$IMAGE_B"
```

Replace the placeholder with the actual 64-hex image ID. If only one image is
available, omit IMAGE_B: the runner measures one version, never invents a before/
after comparison. Capacity mode remains an independent series:

```bash
bash deploy/linux/benchmark/run.sh capacity "25 100" 5 "$IMAGE_A" "$IMAGE_B"
```

Do not mix capacity and controlled results or run concurrent builds/backups/stress
jobs. BENCH_OUTPUT may select a **new absolute directory**, never a previous result
directory or symlink. Existing evidence is refused, never overwritten or removed.

## Temporary data, failures and cleanup

* The lock in `${TMPDIR:-/tmp}/pvpworld-benchmark.lock` must be owned by the current
  user with mode 600, not a symlink. It is opened without truncation; an unsafe
  existing lock causes failure. Do not remove a lock while another test is running.
* Each run uses fresh host-owned setgid directories; no root permission-fixing
  container or privileged helper is needed.
* The driver/helper container is explicitly named/labelled as well as app and DB;
  EXIT/INT/TERM cleanup handles interrupted foreground helpers too.
* Cleanup validates this invocation's random token, exact allowed image, resource
  name, immutable ID and bind-mount containment. DB `-v` removal is allowed only
  for its anonymous PostgreSQL 17 volume, not any named production volume.
* Host output is never deleted by cleanup. Failure logs are captured before owned
  containers are removed. Foreign/ambiguous resources are left for manual review.
  A power loss/SIGKILL cannot execute a trap; inspect matching labels and exact IDs
  before any separately reviewed cleanup. Never use Docker prune for this purpose.
* Keep private/ and helper copies in ignored reports/. Private data contains
  synthetic login/control tokens and must not be published.

## Regression tests

```bash
python3 deploy/linux/benchmark/ownership.test.py
bash deploy/linux/benchmark/fixture.test.sh
```

Unit tests cover host UID 1001, group/mode preparation, original-file preservation,
existing evidence rejection and cleanup identity/mount checks. CLI fixtures execute
the runner with simulated host 1001 / image 1000 through matched and capacity
series and failures, including exit-143/cleanup and foreign-resource refusal.
They never open a Docker socket or start a real game. Fake filesystems/DAC are not
native Linux permission proof: permissions.test.sh supplies that final native check.
