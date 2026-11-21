# Payment lifecycle repair — Stage 1 acceptance

**21 November 2026 — READY FOR LOCAL REVIEW / NOT READY FOR LIVE ACTIVATION.**

Implemented the local lifecycle repair requested in Stage 1 of the payment reactivation audit. NOWPayments and the existing diamond, first-payment, Premium, gift and purchase rules remain in place. No production configuration/database/container, live provider, Cloudflare, backup or HDD was accessed or modified. No commit, push or deployment was performed.

Operator procedures, exact controls and future command examples are in [PAYMENT-LIFECYCLE-RUNBOOK.md](../../deploy/PAYMENT-LIFECYCLE-RUNBOOK.md). That runbook is not deployment or transaction authorization.

## Implemented behavior

| Requirement | Result |
|---|---|
| Separate checkout and settlement | Independent `NOWPAYMENTS_SETTLEMENT_ENABLED`; checkout off can coexist with settlement on. Explicit emergency stop blocks both and all application provider calls. Existing configurations with checkout off and no new setting stay off. Example settings remain off. |
| Refund/dispute/extra-payment reviews | Deterministic durable cases inside existing payment-order records. Verified refunds are processed even after original credit. Review state, prior evidence, resolutions and operator receipts survive reload. No automatic diamond debit, Premium revocation, refund execution or gift confiscation. |
| Exactly-once and first-payment bonus | Original credit and bonus markers remain transactional. Duplicate callbacks, concurrent checks, recovery replays and restart cannot award twice. Provider payment identity cannot be rebound to another order in the existing writer. |
| Missing notification/uncertain invoice | Restricted loopback operation fetches provider status itself, checks saved and asserted identities/price/mode, can bind a genuinely unknown invoice ID, and records a stable operation receipt. No caller-supplied provider response, arbitrary URL, price override or balance editor. |
| Observable failures | Durable failure classes, attempts, retry deadlines, halted/review state; sanitized protected metrics and periodic attention warnings. Verified-funding age is not reset by repeated status checks. |
| Retry/congestion safety | One due attempt per 15-second pass; two provider requests maximum, bounded request tokens, eight-failure exhaustion, exponential backoff and bounded Retry-After. Callback concurrency two, duplicate coalescing, post-commit acknowledgement cache, low FIFO/command admission thresholds. No separate writer or unbounded in-memory queue. |
| Payment validation | Exact USD/crypto decimal comparisons, positive due, valid identity/mode/order/invoice, supported canonical asset/network and response consistency. Raw JSON numeric lexemes remain exact before validation. Responses size-limited; no provider redirects. |
| Hosted asset changes | A newly verified attempt can use another supported canonical asset if invoice/order/USD binding matches. Contradictory same-attempt currency or due changes are held for review. Authorized recovery may approve an actual supported same-attempt currency change without bypassing financial checks. |
| Persistence/uncertain COMMIT | Existing Runtime and PostgreSQL transaction boundaries unchanged. Recovery uses the original settlement ledger reason. Lost COMMIT acknowledgement fences the runtime; reopening the store recovers the single committed result. |
| Customer history | Payment status reads are serialized behind committed work. Open/paused review is visible, payable link suppressed, verified refund status retained after review. Refunding an extra attempt cannot relabel the original purchase as refunded. |

Cases/operations are stored in existing `world_records(kind='paymentOrders')`; no schema migration was necessary. Evidence history is bounded and fails explicitly at its cap rather than silently discarding financial history. Operational references are restricted ticket identifiers, not unrestricted free text.

## Acceptance evidence

Final isolated run: **79 passed, 0 failed, 0 skipped**, **Node.js 24.22.3**, **PostgreSQL 17.12**.

Evidence directory: `reports/payments-stage1-2026-11-21T13-07-18-116Z-3b77d746/`, containing `summary.json` and `tests.txt`. The launcher created a fresh random loopback cluster/database and new report directory, removed inherited production/provider configuration, blocked external HTTP and used only synthetic provider responses/accounts. It stopped its PostgreSQL environment afterward. Task-specific temporary synthetic files and prior failed/passing run evidence were retained; no original evidence was overwritten.

Coverage includes:

- Independent controls, safe legacy defaults, incomplete configuration and emergency-stop refusal, including the credential-check script.
- HMAC rejection/tampering, authenticated GET verification, identity/price/network errors, booleans/malformed values, precise wire decimals, response size and unsafe numeric identities.
- Original invoice retry binding, concurrent creation, uncertain invoice creation and support recovery without creating another payable invoice.
- Early signed IPN arriving before invoice POST completes: capture is durable, verification waits for saved binding and does not falsely quarantine a normal race.
- Duplicate/replayed/late payments and archived invoices, refund/partial-refund/stale-result handling and additional/excess payment cases.
- Durable transaction failure immediately before COMMIT after writes, and **actual COMMIT followed by simulated lost acknowledgement**. In the latter test the durable DB contains one credit while the old runtime refuses further work; restart/replay retains one award.
- Premium and boost purchases, exact paid/bonus accounting, receipt idempotency and persistence after store reopen; gifting rollback/restart and existing monetization behavior.
- A PostgreSQL-backed callback storm with 30 excess distinct notifications: admission remains bounded, no early successful acknowledgement and no grant from the IPN. Duplicate callbacks coalesce; accepted evidence survives reopen.
- Provider outage retries through eight failures and actual store reopen: exhaustion/review survives restart rather than resetting; HTTP 429 guidance and permanent mismatches are observable.
- Slow provider response does not occupy the authoritative FIFO; fairness uses durable progress; pending alerts are sanitized/rate bounded.
- Operator authentication, forwarded/browser/remote denial, loopback CLI-to-runtime recovery, idempotent operator decisions and no balance confiscation.
- Existing request-origin and legal acceptance tests.

Additional checks: nine application/tool JS syntax checks passed; `git diff --check` passed. All **19 PostgreSQL migration files** were compared byte-for-byte against HEAD and are unchanged; hashes are retained in `reports/payment-stage1-migrations.json`.

Earlier synthetic failures during development exposed initialized empty commerce state in test assumptions and a nonstandard recovery ledger reason. The assertions were aligned with initialized state and the recovery ledger reason was corrected. A later targeted regression prevents an extra-attempt refund from mislabeling the original purchase. The final evidence reflects all corrections. No production data was used to make a test pass.

This was the relevant payment/security/economy suite, not the full game/large-geography/performance suite. The four previously classified unrelated full-suite failures were not modified or investigated further. Synthetic success does not certify provider account settings, actual signature interoperability, ingress delivery, commercial eligibility or production-scale latency.

## Main files changed

- `backend/payments.js`: lifecycle controls, admission, provider API/response handling, durable reconciliation, metrics/alerts and transactional settlement extensions.
- `backend/payment-verification.js`: exact decimal/wire JSON handling, identity/asset/network checks and bounded durable review cases.
- `backend/payment-operations.js`: local operator authorization, assertions, recovery and versioned review decisions through the existing runtime.
- `server.js`: payment-only metrics, operator route, serialized payment history, observer and alert integration. The pre-existing two-line initialization eligibility candidate is retained unchanged.
- `assets/payment-history.js`: compact review/partial-refund labels; no Shop redesign.
- `scripts/payment-operations.mjs`, `scripts/check-payments.mjs`: secure loopback client and emergency-stop-aware read-only checker.
- `backend/payment-lifecycle.test.js`, `backend/payment-lifecycle-postgres.test.js`, `backend/payment-operations-http.test.js`: new regression/failure/security coverage. Existing payment/first-deposit fixtures now include actual payment currency; zero due is explicitly rejected in the new coverage.
- `scripts/test-payments-isolated.mjs`, `scripts/payment-test-network.mjs`, `package.json`: reproducible isolated suite, outbound HTTP guard and test registration.
- `deploy/PAYMENT-LIFECYCLE-RUNBOOK.md`, `deploy/PAYMENTS.md`, `deploy/linux/runtime.env.example`: prepared controls/procedures with safe defaults. No actual environment files changed.

Existing `backend/store.js`/`backend/jsonb-batches.js` serialization candidate, benchmark tooling, scheduling/barriers, gameplay/economy code and migration files were not edited by this task. Existing package/test registrations were preserved when adding the payment tests.

## Remaining constraints and explicit authorization gates

1. **Provider documentation/fixtures:** hosted asset switching, same-attempt amount changes, child/repeated payments, exact refund/partial-refund fields and genuine signature serialization need provider-backed fixtures. Unknown schemas/statuses and inconsistent bindings fail to review. No claim is made that optional network metadata exists on every provider response.
2. **Provider approval:** the merchant/product/customer-market eligibility question from the audit remains blocking. No provider inquiry or account request was sent.
3. **Operator/credential setup:** a dedicated secret must be installed privately through an approved deployment. The endpoint is presently disabled in real configuration. Credentials must belong to the intended account/environment and retain access to historical invoices.
4. **External validation:** actual sandbox API/IPN tests need private sandbox credentials and authorization. Current tests use no authenticated provider requests. Real ingress and provider retries remain unverified.
5. **Callback/throughput capacity:** the underlying expensive authoritative commit was deliberately not redesigned. One attempt per 15 seconds means a large payment backlog can take minutes. Callback admission prevents queue growth but cannot guarantee a three-second response if a single world commit stalls. Representative-world loaded p99/backlog testing is required before live use; no 10 Hz or responsiveness improvement is claimed here.
6. **Staffed operations:** warning counters/logs exist, but delivery to an attended monitoring channel, daily provider/game reconciliation and support staffing still need an operator setup/acceptance test. An old unobserved invoice is not proof of payment.
7. **Refund accounting and execution:** review records are implemented, not an automatic refund engine or general-purpose accounting adjustment tool. Actual refund payment, verified USD refund/fee amounts, treatment of consumed/gifted benefits and any compensating ledger change require the approved policy and separate authorization. Operator “external refund reported” does not fabricate an accounting fact or change player balances.
8. **Deployment/live money:** provider approval, approved configuration/revision, normal deployment safeguards and separate canary/refund authorization are mandatory. No checkout or settlement flag was enabled in production, and no actual payment/recovery action was executed.

**Decision:** Stage 1's local repair and synthetic acceptance are complete. It is ready for code review and isolated provider-validation planning. **Live payments remain NOT READY and disabled.**
