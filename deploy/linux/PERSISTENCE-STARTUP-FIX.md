# Startup persistence: bounded JSONB recordsets

## Finding

`PostgresStore.load()` reconstructs state and establishes persistence baselines.
Startup then migrates sessions/accounts, optionally repairs old US geometry,
normalizes districts/cities, constructs the Engine, accrues offline income and
initializes AI/cartels before the `startup-migration` commit. That commit diffs
normalized rows; it does **not** automatically mark every ownership row changed.

The previous `bulk()` encoded an entire changed collection as one JSONB array.
Transfer/gift messages, finance, currency ledger, events/outbox, receipts and
receipt lookups had additional unbounded recordset parameters outside `bulk()`.
All now use the same bounded executor, including imported storage writers that
receive the `bulk` callback.

Ownership is a demonstrated large-change path: Engine initialization changes
cash, income timestamps/factors/caps for records belonging to valid players.
Collection-generation restoration, legacy migrations, city normalization and
US repairs can produce further genuine changes. Those changes must persist;
skipping ownership or advancing its baseline without writing would be unsafe.

There were also unnecessary writes: initialization assigned income timestamps
to ownerless records, although those records cannot earn income. It now assigns
them only to records with an existing player. Capture already initializes its
own timestamp, so this neither loses offline production nor changes capture
rewards. JSON comparisons also ignore object-key insertion order, matching
JSONB semantics; array order and all real value changes remain significant.

The exact largest collection in the failing production restore is **unverified**:
the stack only names a shared helper, and 11.6 million total database rows does
not establish ownership count or changed-row count. Production was not queried.
Startup success/failure now logs counts, aggregate encoded bytes and largest
encoded record size per collection, never record contents or identifiers.

## Safety and memory

- Final encoded UTF-8 JSON arrays are bounded to **4,194,304 bytes and 2,000
  rows**, accounting for escaping, multibyte text, brackets and commas.
- A single record exceeding that safe bound throws `JSONB_RECORD_TOO_LARGE`.
  It is not split, dropped or retried indefinitely. No environment override can
  raise the hard limits.
- Queries execute sequentially through the same authoritative writer inside
  the existing BEGIN/COMMIT. Advisory locking, Runtime FIFO, SQL constraints,
  conflict handling, world/ownership revision expressions and business rules
  remain in place.
- Cartel-finance row counts are summed across batches; duplicate rejection is
  preserved. Duplicate decomposed row identities fail before writing so a
  batch boundary cannot disguise a repeated upsert identity.
- Events/outbox, paid/bonus wallet entries and receipts use the same transaction
  and revision. Later-batch failures roll back everything. Database sequence
  gaps on rollback remain normal PostgreSQL behavior.
- Persistence baselines, world revision, ledger-seen and finance-seen state are
  advanced only after COMMIT. Failed attempts retain pending finance.
- Batch construction serializes one record at a time and retains one bounded
  batch; it never stringifies or slices a complete world array to find bounds.
- Ownership loading uses keyset pages on the existing primary key. It builds
  state and baseline directly, avoiding a second full ownership query result
  and full decomposed array. Full ownership comparisons stage changed baseline
  entries plus removals, rather than copying the entire baseline Map.
- Startup repair and several ownership initialization scans no longer allocate
  full-world `Object.entries`/`Object.values` arrays. Actual state, serialized
  baselines and genuine pending changes still consume memory: this is not a
  promise that an arbitrary world fits a particular heap limit.

No SQL migration is added. All **19 existing migration files remain byte-for-byte
unchanged** and fresh PostgreSQL 17 applied all 19 with their existing checksums.
Keep the current 4 GiB heap allowance until a representative isolated restore
has measured real peak memory; batching does not justify lowering it blindly.

Startup diagnostics include the changed/removed rows and aggregate encoded sizes
for decomposed collections, plus attempted batch counts, encoded bytes and maximum
payload for each actual recordset table (including journal, events, finance,
messages, currency ledger and receipts). A failure identifies its table without
printing a record, identifier, credential or SQL parameter.

## Changed files for this fix

1. `backend/jsonb-batches.js` — shared bounded encoder/executor.
2. `backend/store.js` — all recordset operations, semantic diffs, paged ownership
   loading, duplicate checks and startup size/count diagnostics.
3. `backend/jsonb-batches.test.js` — encoding, boundaries, streaming, rollback
   baselines and recordset coverage.
4. `backend/persistence-batches-postgres.test.js` — opt-in isolated PG17
   startup, rollback, duplicate/retry, revisions, ordering and scale regression.
5. `backend/passive-income-postgres.test.js` — obsolete $1/hour expectations
   corrected to the existing $2/hour rule; no economy code changed.
6. `engine.js` — avoid ownerless income timestamp writes.
7. `server.js` — avoid unnecessary ownership temporary arrays/repair map and
   report sanitized startup change summaries.
8. `world-systems.js` — avoid temporary ownership arrays in initialization scans.
9. `ownership-index.js` — scan collection restoration without a temporary array.
10. `contested-core.js` — build initial counts without an entries array.
11. `package.json` — register tests, including `npm run test:persistence`.
12. `deploy/linux/PERSISTENCE-STARTUP-FIX.md` — this report and test procedure.

## Validation performed

Tests used disposable local Docker PostgreSQL **17** with tmpfs storage, its own
explicit container name, loopback test port and no Docker volumes. Client tests
used Node **24.22.3** in an existing immutable image with read-only source
overlays, without starting the game or rebuilding a production image.

- Original unbounded synthetic recordset reproduced PostgreSQL error **54000**.
- The bounded path persisted **10,000 ownership records / 345,640,000 aggregate
  data bytes**. Across recordset writes the largest parameter was **4,190,836
  bytes**; ownership required 83 batches. Reload and no-change recommit did not
  rewrite ownership or duplicate capture events.
- **11,600,000 synthetic rows** streamed through 5,800 bounded encoder batches
  without constructing a full-world rows array. This is an encoder-scale test,
  not a claim that 11.6 million rows were inserted into PostgreSQL.
- Startup test restored 6,001 ownership records, ran actual session/account,
  repair/district and Engine startup initialization, and committed 3,001 changed
  player-owned rows in two batches. All 3,000 ownerless rows remained revision 1;
  changed rows became revision 2. A no-change recommit changed no ownership.
- Later-batch SQL errors, oversized individual records and receipt collisions
  rolled back world/ownership, journal, currency ledger, events and receipts,
  without advancing baselines. Event order, unique retry, receipt read batching,
  shared receipt revisions and later-batch finance duplicate rejection passed.
- Full default suite: **791 passed, 31 skipped, zero failures** (822 tests).
  Optional database suites require explicit URLs; large tests require opt-in.
- Expanded Node 24/PG17 run: 31 of 33 passed initially. The two failing income
  expectations also failed with the unchanged Git HEAD store. After correcting
  those stale expectations, the final complete Node 24/PG17 run passed **all 33
  tests with no skips or failures**. The initial failure evidence is retained.
- Final startup/bootstrap, private repair-evidence and row-diff smoke tests:
  **15 passed**.
- Migration raw-byte comparison, syntax checks, Git whitespace checks and the
  source security scanner passed (no secret values printed).

## Repeating isolated tests

Fast checks, from the repository root:

```bash
npm run test:persistence
```

Without a test URL, PG tests skip deliberately. For full validation use a NEW,
disposable database only. Example on an isolated development Docker host:

```bash
# Use an unused local port. No production Compose or runtime files are read.
name="pvp-persistence-test-$(date -u +%Y%m%dT%H%M%SZ)"
image='postgres@sha256:40865bc877a289da75963d97d72b59633f639fc5af7a4e856bfa3714cae5b536'
docker create --pull never --name "$name" \
  --label pvpworld.role=persistence-regression \
  --memory 4g --memory-swap 4g \
  --publish 127.0.0.1:55479:5432 \
  --tmpfs /var/lib/postgresql/data:rw,size=3g \
  --env POSTGRES_HOST_AUTH_METHOD=trust \
  --env POSTGRES_DB=pvp_persistence_test_batches "$image"
docker start "$name"
docker exec "$name" pg_isready -U postgres -d pvp_persistence_test_batches
# Wait/repeat pg_isready until accepting connections before running tests.
PERSISTENCE_BATCH_TEST_DATABASE_URL='postgresql://postgres@127.0.0.1:55479/pvp_persistence_test_batches' \
PERSISTENCE_BATCH_SCALE=1 node --max-old-space-size=4096 --test --test-concurrency=1 \
  backend/jsonb-batches.test.js backend/persistence-batches-postgres.test.js \
  backend/row-diff.test.js
```

The new PG suite refuses non-loopback hosts or a database name outside the
`pvp_persistence_test_` prefix, and never reads `DATABASE_URL`. Test worlds have
random synthetic identities; no truncate/reset or production snapshot is used.
Trust authentication is solely for this disposable, loopback-only test DB.

Before removing the test container, inspect its exact name/ID, label, pinned
image, loopback port and tmpfs data mount. Stop and remove only that verified
container by its immutable ID. Never use prune, wildcard deletion or a production
Compose cleanup command. There is no test volume to delete.

## Recommendation and remaining validation

**Recommend a focused Git commit for the 12 files listed above**, after review,
with title `Bound PostgreSQL recordset writes and reduce startup allocations`.
Do not include unrelated benchmark/preview work already present in the tree.
Nothing has been staged, committed, pushed, deployed or restarted by this task.

Before production deployment, validate against a representative restore in an
explicitly isolated environment and inspect the startup collection size/count
summary, peak RSS/heap, startup duration and rollback behavior. The exact failing
production collection remains unknown without that evidence. Unusually large
single records now fail clearly rather than triggering an oversized recordset;
they may require separate data-model work. More round trips are intentional;
their effect on a genuine large-world startup remains to be measured.

Production PostgreSQL, runtime secrets, backup archives, active production
containers, Cloudflare, authority approval controls and the HDD were untouched.
