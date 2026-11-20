# Simulation throughput diagnostic experiment

This adds observation to the **isolated benchmark only**. It neither rebuilds nor
changes the application image. Six modules are transformed in memory by the
benchmark preload, with original/transformed SHA256 provenance. Exact source
signatures must match or startup fails; do not bypass a mismatch. Diagnostics are
off by default and require the synthetic perf-linux database and development mode.
No production checkout source, migration, configuration, database or volume is
modified. The normal 100 ms tick, 250 ms publication interval, authoritative FIFO,
transaction boundaries, durable ACKs and game rules remain intact.

## Operator procedure on PC 2

Run as pvpdeploy, without sudo, from the **reviewed repository checkout** (not a
backup directory). All updated benchmark helpers must be present; copying only
run.sh is insufficient. Use the existing installed geography and image. Do not
start Compose, the game service, a tunnel, backups, or mount the HDD.

```bash
# From the reviewed checkout root. Read-only image resolution; no image build.
IMAGE="$(docker image inspect pvpworld:80b0647294b96223bc2c9b3fcee94b2eb05ce84b --format '{{.Id}}')"
[[ "$IMAGE" =~ ^sha256:[a-f0-9]{64}$ ]] || exit 1
bash deploy/linux/benchmark/permissions.test.sh "$IMAGE"

# Small diagnostic smoke run: 1 player, unchanged 15 s warmup / 60 s measurement.
BENCH_DIAGNOSTICS=on bash deploy/linux/benchmark/run.sh capacity "1" 1 "$IMAGE"

# Instrumentation calibration: same image and fixture, 5 OFF + 5 ON runs.
# a=OFF, b=ON; order alternates a/b then b/a between rounds.
BENCH_DIAGNOSTICS=paired bash deploy/linux/benchmark/run.sh capacity "30" 5 "$IMAGE"

# Only after the calibration is acceptable: 5 diagnostic 30-player repeats.
BENCH_DIAGNOSTICS=on bash deploy/linux/benchmark/run.sh capacity "30" 5 "$IMAGE"
```

The runner prints a NEW reports/linux-benchmark-UTC-nonce directory for each
invocation. Never point BENCH_OUTPUT at existing evidence. It rejects reuse and
symlinks. Run series sequentially, on the same otherwise idle host; retain the
printed paths, all failures, host/cgroup snapshots and resource settings. Capacity
mode removes CPU quotas but retains 8 GiB app / 2 GiB DB limits, AI=0, the original
workload and fixture reset checks. It uses only benchmark names, loopback ports,
a private Docker network and a fresh anonymous synthetic PostgreSQL volume.
Default non-root image identity and host supplementary-group access are retained.
Cleanup validates run labels, names, images, mounts and immutable IDs; ambiguity
fails closed. INT/TERM cleanup retains evidence. SIGKILL/power failure requires
manual identity inspection; never use prune or delete a production volume.

Review evidence/r*-n*-?-diagnostics.json and diagnostic-report.json. The original
run JSON, summary.json and runs.csv remain available. New diagnostic files and
report are created exclusively and cannot overwrite an earlier file. Do not share
private/ (synthetic login/control tokens). New diagnostic files contain only
aggregate metrics, numeric timeline entries and code hashes: no player identity,
position, message, session token, SQL text, parameters or credentials.

Calibration reports medians, ranges and coefficient of variation for ACK p95,
tick interval, state gap and process CPU. PASS requires at least five runs per
arm with every median ON/OFF ratio <=1.03. NEED_5_REPEATS is not an overhead pass.
OVERHEAD_REVIEW_REQUIRED means investigate/repeat matched calibration before
using fine-grained diagnostic timing for conclusions. High variability can hide
small overhead even with PASS: retain all samples and inspect CV/ranges. This is
an engineering acceptance threshold, not a statistical confidence interval.

## What the new evidence separates

| Evidence | Interpretation |
|---|---|
| timer callbacks, lateness, missed nominal slots, skipped-by-pending-phase | Distinguishes callbacks suppressed by pendingTick from delayed event-loop delivery. Missed slots use the nominal 100 ms grid, not Node's internal timer rescheduling. |
| accepted/executed/completed Hz, pendingDurationMs, pendingWindowClippedMs | Measures the gate, including FIFO waiting and awaited publication. Boundary-crossing ticks can produce different counts. |
| pendingPhaseWallMs and bounded phase trace | Window occupancy in queue/setup, simulation, preparation, SQL, post-commit and awaited publication. First 512 transitions are retained; later transitions are counted as dropped, not allocated indefinitely. |
| simulation.synchronous | Main-thread engine + AI execution, separate from persistence and publication. |
| store.prepare / store.sqlTransaction / store.postCommit / store.total | JS decomposition/diff/event preparation; BEGIN-to-COMMIT wall including inter-query JS; baseline publication; inclusive commit scope. |
| sql.writer/pool.OP.wallMs and dispatch | Fixed operation category only. Promise wall includes PostgreSQL, socket I/O and event-loop callback waiting; dispatch measures synchronous client work. It is not a pure SQL execution timer. |
| broadcast.fifoWait / immediateYield | Authoritative read scheduling versus setImmediate yield, without bypassing the FIFO. |
| broadcast.prepare / worldSnapshot / interest | Inclusive viewer snapshot helper; engine shared-epoch/private-state work; interest filtering. coldEpochs counts cold shared snapshot work. |
| broadcast.deltaEncoding / finalAssembly / byteLength / transportEnqueue | State comparison/encoding; final JSON text; UTF-8 sizing; ws.send/res.write enqueue. Enqueue does not mean network delivery. Legacy packet gaps measure actual client arrivals. |
| *.sampledThreadCpuMs | Current-thread CPU sampled every 64 synchronous scope invocations. Async scopes intentionally have no per-span CPU attribution. JSON subscopes are sampled 1/64 too. |
| threads main/tiles/routing runtime + runqueue wait | Linux schedstat deltas using TIDs registered in shared memory, at the same main-window boundaries, without worker request/reset messages. |
| process/main CPU, GC, cgroup PSI/throttling, client gaps and ACKs | Separates whole-process CPU from main-thread work and worker/native background activity; retain legacy pressure and DB statistics. |
| stateAtStart/End aggregate counts | Shows stored/active/offline jobs, players and registered points without retaining their records. |

Scopes nest: **do not add parent and child costs**. store.sqlTransaction includes
some JS between queries; its residual after query promise time is not necessarily
pure CPU. Thread CPU versus wall is evidence of computation/waiting, not an exact
causal attribution. A saturated worker and delayed main thread suggest contention;
they do not prove it. Whole-process CPU minus registered threads also includes
V8/GC/libuv native threads. schedstat snapshots are sequential around a common
monotonic boundary, not atomic; zero wait can reflect disabled kernel scheduler
statistics. Missing/restarted TIDs are explicitly unavailable. Native CPU coverage
must be true before using per-thread conclusions.

The server opens one monotonic window after warmup and freezes it before drain.
Spans crossing its boundaries are excluded and counted; gate occupancy is clipped.
Counters and histogram memory are bounded. Quantiles are upper bounds from log
histograms, not exact percentiles. GC overlap is clipped to shared boundaries;
observer events delivered after stop are omitted. Legacy probe windows begin just
before the diagnostic window and end just after it; use the new window for stage
comparisons. The legacy ACK cohort includes measurement commands completed during
drain; clientWindow additionally reports ACK completions inside the server window.
Client starts a little after the start handshake and stops before the stop reply;
both epoch boundaries are recorded. Packet gaps include delta states: they are
not a count of complete snapshots, and nominal publication frequency is 4 Hz.

## Current diagnosis and falsifiable experiment

These rankings use the supplied native baseline, **not new PC 2 measurements**.

1. **Awaited publication holding pendingTick** is the strongest gate hypothesis.
   Broadcast pass mean 110.5 ms exceeds a nominal 100 ms tick by itself. Publication
   also waits in the command FIFO. Falsify its dominance if publicationCompletion
   occupancy and publication-phase skipped callbacks are small across repeated
   30-player windows; timer lateness or persistence must then explain the gap.
2. **Synchronous per-viewer broadcast work** is the leading CPU candidate (legacy
   broadcast 91.7 ms). Snapshot preparation, filtering and encoding may repeat
   expensive work for each recipient. Falsify if these synchronous spans and their
   sampled CPU are small while FIFO wait/yield or SQL occupies most of the window.
3. **Persistence and CPU contention** may amplify both: commit 42.6 ms, simulation
   38.3 ms, process CPU ~496%. Do not equate 496% with a busy JS main thread.
   Small prepare/SQL occupancy weakens persistence; low main runqueue wait and
   low worker/native background CPU under low host pressure weaken contention.
   Query-promise wall alone cannot distinguish slow PostgreSQL from delayed Node
   callbacks: correlate DB stats, main CPU, event-loop delay and host pressure.

The smallest falsification test is the one-player smoke plus matched 30-player
OFF/ON calibration above: inspect pending-phase occupancy/skips, broadcast stage
CPU/wall, SQL promise wall and registered-thread runtime in the same window. No
system is disabled and no tick frequency changes. The subsequent five ON repeats
test stability. If SQL versus callback waiting remains ambiguous, a later reviewed
experiment can add synthetic-DB server-side query-duration aggregation; this task
does not alter DB logging, configuration or production code to guess that result.

## Local validation and limits

```bash
node --test deploy/linux/benchmark/diagnostic.test.mjs
python3 deploy/linux/benchmark/diagnostic-report.test.py
python3 deploy/linux/benchmark/ownership.test.py
bash deploy/linux/benchmark/fixture.test.sh
node deploy/linux/benchmark/diagnostic-overhead.mjs
```

Validation passed: 9 top-level Node tests (including 20 nested transaction,
rollback, interest, wire and row-diff tests), 7 report tests, 7 ownership tests,
and 6 simulated Docker CLI scenarios. All benchmark MJS files and both changed
shell scripts pass syntax checks. Production source/image definitions are
unchanged and all 19 migrations match the original bytes.

CLI fixtures prove orchestration/cleanup, not native permissions or throughput.
Windows Node v26.13.1 collector checks were noisy: short-batch median ON/OFF ratios
were 0.9968 and 1.0376 (the second requires review). Increasing each arm from 250
to 2500 iterations produced 0.9901, below the 3% threshold, but individual batches
ranged about 0.9–1.4 seconds. All results are retained; this does not establish
negligible native overhead. Target Linux image Node v24.22.3 still requires the
permission probe, smoke and paired overhead calibration. No new native performance
numbers are claimed.

**READY for isolated native PC 2 testing.** Production optimization, image rebuild,
deployment, commit, push and cutover are outside this change.
