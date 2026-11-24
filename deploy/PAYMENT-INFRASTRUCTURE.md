# Coinremitter infrastructure candidate — operator runbook

This is a reviewed source candidate. Nothing here authorizes deployment,
live credentials, wallet withdrawals, real transfers or payment activation.
Use the existing reviewed deployment/authority/stop procedure for any later release.

## What changed

Full payment evidence remains in `world_records(kind='paymentOrders')`. PostgreSQL
loads a bounded working set; indexed reads hydrate a pinned order inside the FIFO.
Only committed, unpinned rows can be evicted, together with their persistence
baseline. Eviction never issues SQL DELETE. Development FileStore keeps its full
legacy representation and is not a production-scale archive.

New checkout admission counts active/unresolved obligations, not historical rows:
two active unpaid invoices per player, five newly issued intents per player/hour,
256 unresolved obligations globally. A retry uses its original identity. Expiry
releases a quiet unpaid slot but does not cancel evidence or late recovery.
Funded, unknown and malformed financial states remain conservative obligations.
Known failures before Create dispatch become `creation_rejected`; ambiguous
Create outcomes stay `creation_unknown`. Neither is automatically recreated.

Slow provider requests run outside authoritative SQL transactions. Order-scoped
work is bounded; final FIFO mutations still revalidate identity, generation,
account availability, observations and receipts. Callback hints deliberately do
not wait behind a long same-order provider read: they advance durable generation
and invalidate stale evidence. They never authorize a grant.

The single world advisory-locked PostgreSQL writer remains mandatory. This does
not introduce active/active financial writers. SQL uniqueness backs up local
gates; process-local locks alone are not settlement protection.

## Defaults and safe configuration

All names below have the prefix `COINREMITTER_`. Existing activation, private-file,
wallet/network/profile, qualification, runtime authority and durable stop controls
are unchanged. Infrastructure configuration does not enable payments.

| Suffix | Default | Bounds / meaning |
| --- | ---: | --- |
| PROVIDER_LIMIT | 55 | 4–55 dispatches per rolling minute |
| SETTLEMENT_RESERVE | 20 | 1…limit−1, never borrowed by quotes/creation |
| PROVIDER_CONCURRENCY | 4 | 1–8 |
| WALLET_CONCURRENCY | 2 | 1…global concurrency |
| PROVIDER_QUEUE | 96 | 1–512 queued provider requests |
| QUOTE_QUEUE | 32 | 1…provider queue |
| PROVIDER_WAIT_MS | 5000 | 1–15000, queue wait, not a transaction timeout |
| PAYMENT_CONCURRENCY | 2 | 1–3; 2 leaves room under existing FIFO backpressure |
| PAYMENT_QUEUE | 64 | 1–128 |
| ORDER_QUEUE | 4 | 1–8 |
| PAYMENT_WAIT_MS | 5000 | 1–15000 |
| ACTIVE_INVOICES_PER_PLAYER | 2 | 1–10 |
| UNRESOLVED_LIMIT | 256 | 2–1024 |
| INVOICES_PER_HOUR | 5 | 1–100 |
| RATE_TTL_MS | 20000 | 1000–30000 |
| WALLET_TTL_MS | 120000 | 1000–300000, quote minimum only |
| METADATA_TTL_MS | 60000 | 1000–300000, includes fee policy |
| RECONCILE_BATCH | 4 | 1–8 orders per existing 15-second pass |

Working-set bounds are 256 entries, a hard 16 MiB payload budget and at most 64
additional pinned entries; cache defaults are 32 entries and 128 waiters per
refresh. Both are deliberately finite. Cold 500-request quote bursts can be
rejected even when warm 500-request bursts are served. Do not raise bounds merely
to hide overload. Provider deadlines remain 12 seconds. Financial COMMIT is never
cancelled by a queue deadline or frontend disconnect.

Quotes are estimates. Rates, wallet minimums and metadata use policy-scoped,
bounded single-flight caches. Wallet identity and invoice payment/confirmation
evidence are read afresh for checks/recovery; they are not cached. Checkout
revalidates wallet minimum and fee metadata before creating its durable intent.
The returned invoice amount and policy are independently checked before exposing
a payable URL. A warm checkout needs three provider calls; a cold one can need
six including the three shared quote refreshes. No claim of unlimited provider
capacity is made.

HTTP 429 applies a shared cooldown, using valid numeric/HTTP-date Retry-After
(up to 24 hours; malformed values default to 60 seconds). Queued work has a
deadline; no automatic Create retry occurs. Transient read failures use existing
durable exponential backoff, now with bounded jitter and Retry-After. After eight
failures or non-transient verification failure, a review/halt remains required.
Queue deferrals do not manufacture financial failures or exhaust that retry budget.

## Diagnostics and incident handling

Use the existing authenticated metrics/local operator interfaces. Do not publish
operator reports or provider payloads. New aggregate fields include:

- Provider used/limit/reserved, usedByClass, active, queue by class, high-water
  queue/active counts, max queue wait, cooldown, failures, 429s and timeout counts.
- Cache hits/misses/coalesced refreshes/rejections, hitRate, entries, pending and age.
- Payment work active/queued/key count; bounded historical resident bytes,
  hydration/eviction/query counts and total durable record count.
- Process-lifetime duplicate-create/recheck counters under `replays`; these count
  observed idempotent requests, not proof of provider-side duplicate transfers.
- Coinremitter whole-history delivery/review/halt counts; bounded active backlog,
  oldest verification age and overdue counts. Age projections refresh at admission
  and maintenance and may lag a newly committed transition until the next pass.
- Legacy whole-history open-review/halt counts and bounded active age projections;
  `diagnosticsIncomplete` is explicit for unsupported legacy evidence or if the
  1024-record sample bound is exceeded. `unclassifiedRecords` counts active rows
  whose diagnostics could not be classified. These warnings also trigger the
  existing throttled payment alert, including when checkout is disabled. Unknown
  amounts are not treated as zero, and diagnostics never rewrite original records.
  Historical summary warnings remain conservative until the store is reopened.

Temporary quote queue pressure is different from halted financial verification.
Review an old order by its exact ID rather than relying on the latest history
page. Reports default to the newest 50; player history is newest 20. Never delete
records, clear review hashes or invent provider confirmations to free admission.

For unknown Create outcomes: stop new checkout if necessary, find the existing
invoice through the provider's approved operator workflow, and use existing
protected recovery with the original order, price, wallet and references. Do not
create a replacement blindly. Recovery grants nothing; settlement still requires
its independent observations. Late Paid recovery additionally requires the
existing evidence-bound, time-limited explicit approval and two fresh reads.
The JSONB key-order fix preserves the parser's original evidence hash layout.

Emergency stop closes queued work and aborts provider reads. A financial COMMIT
already admitted before the stop barrier completes under the existing semantics;
the stop acknowledgement waits for it. Uncertain COMMIT fences the runtime and
requires reopen/reconciliation, never an in-process blind retry.

## Migration and rollback — future reviewed deployment only

1. Keep new checkout disabled. Inventory pending invoices and ensure settlement
   handling is understood. Obtain an independent verified encrypted database
   backup and use the normal authority/deployment gates. Do not run this candidate
   against production just to test it.
2. Rehearse migration 020 against an isolated snapshot with payment integrations
   disabled. Preserve all original 19 migration bytes/checksums. This candidate
   adds exactly `020-payment-infrastructure.sql`.
3. Read-only preflight must count duplicate request identities, Coinremitter
   wallet/invoice and wallet/provider identities, and legacy `(mode,paymentId)`
   associations across both `paymentId` and `attempts`. A nonzero ambiguous count
   is a STOP. Do not delete or reassign records to make the migration pass.
4. Migration 020 adds safe lifecycle projections, lookup/admission/history/due
   indexes, unique identity indexes and `payment_bindings`. It does not rewrite
   original evidence. All work, including legacy association backfill, is in the
   normal migration transaction. Ambiguity rolls it back and releases the writer.
   Non-concurrent index creation can take locks and consume disk/WAL; measure this
   on the snapshot and reserve maintenance capacity before production approval.
5. After the separate release approval, use the normal exact-revision procedure;
   verify schema checksums, revision, health, cold history, pending recovery and
   diagnostics before considering checkout. Keep live activation separate.
6. For code rollback, stop/disable payments and use the normal reviewed rollback.
   Leave migration 020 and all evidence intact: the prior code can still load the
   original `world_records` representation and ignores the additive association
   table. It loads all history, so rehearse its memory requirement. Never remove
   the table/indexes/functions or restore a stale database automatically.

## Reproducible isolated qualification

Use Node.js 24.22.3 and an absolute embedded PostgreSQL 17 module; the launchers
allocate fresh random loopback-only databases and block external HTTP. No
caller-supplied database URL or production credentials are accepted.

```powershell
& $node24 scripts/test-coinremitter-release.mjs $postgres17Module $jsdomModule
& $node24 --expose-gc scripts/benchmark-payment-infrastructure.mjs $postgres17Module $frozenReferenceCandidate
& $node24 scripts/prepare-coinremitter-release.mjs
```

The last command creates a hash manifest, not a commit or deployment. The frozen
reference must retain its reviewed 143-file source manifest. New output directories
are random and previous failure evidence is retained. The benchmark uses synthetic
profiles and provider fixtures only. Native Linux permission/overlay tests that
skip on Windows must be executed separately in a safe Linux scratch environment.

Integration qualification is not real-money approval. Provider behavior, actual
wallet/network/fees, runtime authority, private mount permissions, backup readiness,
public callback behavior and release approval must be requalified before activation.

## Follow-up review corrections

- Malformed legacy monitoring records no longer prevent game startup. Evidence
  is retained and incomplete diagnostics are explicit, rather than inventing zero
  balances or silently classifying malformed financial records as resolved.
- Legacy polling follows attempt and notification activity, not just invoice age.
  Indexed selection and JavaScript eligibility are checked together before the
  bounded maintenance batch is selected. Dirty notifications remain actionable.
- One financial work permit and one queue slot are reserved ahead of checkout
  HTTP work. Production financial concurrency is 2–3 and queue capacity is 2–128;
  lowering either to one fails configuration. Per-order exclusion, deadlines,
  provider budgets, final FIFO revalidation and emergency stop remain mandatory.
- Old unresolved invoices are included before terminal history. Authenticated
  `GET /api/payments/history?after=<next>` provides owner-bound keyset pages of 20.
  The checkout has a previous-history button, retaining at most 200 older rows
  in browser memory. This does not hydrate the financial working set.
- Local operator reports support `{type:"report",page:true}` and the returned
  `next` cursor as `after` on subsequent calls. Existing operator authentication
  still applies; no new public administrator endpoint exists. Page mode filters
  by provider and environment. Default reports prioritize unresolved evidence.
- A confirmed pre-dispatch rejection exposes `canRetryCreation`. Only that
  result clears the browser nonce for a later explicit click. Uncertain creation,
  network errors and issued invoices keep their existing identity.
- New PostgreSQL purchase fulfillment uses the existing durable payment order,
  unique provider binding, receipt and currency ledger rather than appending a
  second unbounded receipt copy to character JSON. These writes are in the same
  authoritative transaction; failed SQL rolls back balance and order together.
  Existing inline receipts remain readable and untouched. FileStore, daily test
  credits and referral receipts retain their existing behavior.

Migration 020 has never been approved/applied to production by this workflow.
Its final source includes the reviewed projection corrections; the original 19
migration files remain byte-identical. If an operator previously applied another
020 checksum in a test database, use a fresh isolated restore. Never edit an
applied production checksum to force acceptance.

## Remaining deployment qualification

Git publication does not activate checkout. Before a separately approved deploy:

1. Rehearse the final 19→20 migration on a verified isolated production snapshot.
   Measure locks, duration, disk/WAL growth, binding conflicts and aggregate
   financial invariants. No destructive repair is authorized by this runbook.
2. Check existing character payloads against the encoded record limit. New
   payments no longer grow inline receipt arrays, but existing oversized legacy
   arrays are not silently truncated or converted. Referral and development
   receipt growth is outside this purchase-specific change. A failing legacy
   record needs an evidence-preserving, separately reviewed repair.
3. Run native Linux private-file, stop-latch and deployment-overlay checks;
   verify encrypted backup readiness, exact image/revision and disabled startup.
4. Revalidate private wallet/network, minimum confirmations, current fee/minimum
   policy and callback health on the actual server. Keep unsupported assets off.
   Do not reuse lab credentials or saved test invoice URLs as production inputs.
5. Verify settlement-only monitoring and recovery before explicitly authorizing
   public checkout. Never fabricate provider confirmation or manually credit a
   balance to demonstrate a successful payment.
