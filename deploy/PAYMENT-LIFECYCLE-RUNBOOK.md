# Payment lifecycle operations — Stage 1

**Local implementation only, 21 November 2026. No deployment or activation is authorized by this document.** NOWPayments remains the provider. Production configuration, game, database and external integrations were not accessed or changed during this implementation. Provider eligibility from the reactivation audit remains unresolved.

## Controls

| Setting | Meaning | Safe default |
|---|---|---|
| `NOWPAYMENTS_ENABLED` | Create new quotes/invoices. Requires settlement enabled. | `0` |
| `NOWPAYMENTS_SETTLEMENT_ENABLED` | Accept signed IPNs and verify/settle existing invoices, including operator recovery. | Explicit `0` in the example. If omitted, inherits the legacy checkout flag for backward compatibility. |
| `NOWPAYMENTS_EMERGENCY_STOP` | `1` stops checkout, provider calls, IPNs, reconciliation and recovery. | `0`; it never enables either other control. |
| `PAYMENT_OPERATIONS_TOKEN` | Dedicated high-entropy secret for direct local operations. Not the marketing password, API key or IPN secret. | Empty: endpoint disabled. |

All flags accept only `0` or `1`. Checkout without settlement is refused at startup. Active processing requires API key, IPN secret, correct HTTPS public origin and matching live/sandbox mode. Config is read at startup; changing a file alone does not update a running process.

**Future settlement-only configuration**, after approval of the revision and provider/account review: checkout `0`, settlement `1`, emergency stop `0`. This can deliver real outstanding purchases, so changing these settings or running recovery on production needs explicit authorization. Do not change them as part of reading/testing this runbook. For an emergency processing stop use emergency stop `1`; callbacks receive failures and must be replayed after resolution. Never disable signature verification to clear a backlog.

Do not rotate provider credentials until access to historical invoice/payment IDs with the replacement credentials has been verified. Mode separation is enforced; merchant-account identity across different API keys is an external account verification requirement.

## Transaction and storage model

The existing running game's `Runtime.run()` is the sole payment writer. API requests occur outside that FIFO. Settlement, diamonds, first-payment bonus, wallet/ledger, order marker and recovery receipt commit together. Failures roll back; uncertain COMMIT outcomes fence the runtime. Restart/reload the durable world after investigating, then retry the **same** operation request ID. Do not edit balances or run a second offline settlement process.

No SQL migrations were added or changed. New fields live inside existing `world_records(kind='paymentOrders')` records:

- `attempts`: exact decimal strings, canonical asset, original due, verified status/timestamps and first-observed funding time.
- `notificationVersions`, fingerprinted recent `events`: schedule verification without granting from an IPN.
- `reconciliation`: per-attempt failure count, sanitized error class, next retry, halted marker, checked notification generation and last success/failure.
- `reviews`: deterministic cases for refunds, disputes, extra/excess payments, inconsistent responses and unavailable recipients. Cases retain earlier evidence/resolutions, capped at 20 changes per case; overflow refuses further mutation and requires escalation rather than discarding evidence.
- `operations`: durable request hash, local-operator actor label, reference, decision and result. Limit 100 operations per order; never delete history to bypass it.

One invoice grants its purchased amount at most once. A second deposit on that invoice becomes a review case; it is not another automatic top-up. A verified refund does not automatically debit diamonds or revoke Premium/gifts. Review closure records a decision, not movement of money. `external_refund_reported` is an operator report requiring external evidence: it does not prove an exact refunded USD amount or populate accounting revenue/refund totals.

## Bounded work and congestion

- One reconciliation pass every existing 15-second timer, at most **one due attempt per pass**, one reconciliation check active. No in-memory work backlog is created.
- Up to two provider requests in flight; shared four-token budget refills one token per 500 ms. Requests are refused when the budget is empty, not queued. Provider responses are capped at 256 KiB and 12-second fetch deadlines; redirects are refused.
- Up to two distinct callbacks admitted concurrently. Identical in-flight callbacks coalesce. A 256-entry post-COMMIT acknowledgement cache avoids recent duplicate writes. After restart, persisted fingerprints prevent duplicate notification generations.
- Admission refuses when authoritative depth is already 4 or pending command batch count is 8. HTTP failures/backpressure never acknowledge a notification before durable capture. One operator action is active at a time; operator endpoint also limits requests to 10/minute.
- Retryable errors back off from 60 seconds exponentially, capped at one hour, obeying a bounded provider Retry-After. After eight failures the attempt halts with a review case. Identity/price/asset/schema/authentication failures halt immediately. New/replayed IPNs do not reset exhaustion. Explicit verified operator recovery is required.
- Reconciliation fairness uses durable last-progress timestamps, not an evicting transient order queue. Provider waiting never holds the authoritative FIFO; the final world commit still does.

This deliberately limits payment write pressure while the simulation bottleneck remains unresolved. Capacity is roughly four verification attempts/minute; a large simultaneous backlog **will exceed** the earlier healthy-case 90-second delivery aspiration. Do not promise that SLA at arbitrary load. Monitor queue age and funded orders; if expected launch traffic needs higher throughput, measure representative-world callback/commit timing and review a bounded batched design separately. Do not increase concurrency or add another writer merely to clear the queue.

Provider callback deadlines are not guaranteed by an admission cap: a single expensive authoritative commit can still exceed three seconds. Real loaded-world p99 testing and provider retry configuration remain launch prerequisites. [Provider callback and retry requirements](https://nowpayments.zendesk.com/hc/en-us/articles/21395546303389-IPN-and-how-to-setup).

## Monitoring and triage

The existing protected `/api/metrics` response has a `payments` object. It contains counts/timing/error classes, not player names, wallet addresses, secrets or provider bodies. It includes active callbacks, callback maximum latency, rejected callbacks, verified checks, open review cases, halted attempts, uncertain orders, older unobserved invoices and funded-pending orders. Counters reset on process restart; durable attempt/case state does not.

The payment timer emits a sanitized `attention_required` warning at most once/minute when attention counts are nonzero, plus classified reconciliation failures. Connect these warnings/metrics to an operator notification channel before any live enablement; logging alone is not an attended support service.

Priorities:

1. Runtime/DB failure or uncertain COMMIT: no further actions; inspect sanitized health/logs and follow normal restart/restore procedure. Never automatically repeat with a new request ID.
2. `provider_auth`, identity/price mismatch or halted attempts: stop investigation at the evidence boundary; verify credentials/account/mode and provider facts. Never override saved price or recipient.
3. Verified funds older than five minutes without credit: investigate promptly. Funding age is retained even across successful polling, so repeated checks cannot hide a stuck funded payment.
4. Refund/dispute/extra-payment cases: reconcile provider status, original credit, benefits already consumed/gifted and policy; obtain an authorized decision. No automated confiscation.
5. Uncertain creation or an invoice older than five minutes with no notifications: a possible missing-IPN/recovery case, **not proof that a customer paid**. Abandoned unpaid invoices are lower-priority than funded exceptions.

## Secure operator interface

`POST /api/payments/operations` is available only with the dedicated token and a direct loopback socket **inside the application's network namespace**. Forwarded/Cloudflare headers, browser Origin/Cookie headers, remote clients and missing/incorrect credentials are refused. It is not part of the marketing dashboard and does not accept a general balance edit, arbitrary URL, provider response or refund execution command.

The CLI `scripts/payment-operations.mjs` connects only to `127.0.0.1`. It reads the token from the environment and never prints it. It defaults to `$PORT`/8770 inside the container. A host-side request through Docker port mapping may have a nonloopback socket address and is intentionally rejected: run the CLI with `docker exec` inside the existing application container. No extra container, database client or writer is needed.

**Commands below are prepared for a separately approved deployment; they were not executed.** Keep action files and outputs private. The fixed container name is the existing Ubuntu deployment; verify its revision/identity first using the normal procedure.

Ubuntu operator shell:

```sh
umask 077
mkdir -p "$HOME/private-payment-ops"
# Create action.json privately using your editor; no credentials belong in it.
chmod 600 "$HOME/private-payment-ops/action.json"
docker exec -i pvpworld-game-1 node scripts/payment-operations.mjs --stdin \
  < "$HOME/private-payment-ops/action.json" \
  > "$HOME/private-payment-ops/result.json"
```

For a local Windows test environment, PowerShell can pipe the private JSON into the same CLI inside that test container:

```powershell
Get-Content -Raw 'C:\private-payment-ops\action.json' |
  docker exec -i YOUR_VERIFIED_TEST_GAME_CONTAINER node scripts/payment-operations.mjs --stdin
```

Do not paste API/IPN/operator secrets into chat, command arguments or JSON actions. An owner must privately install a dedicated random token (recommend 32 random bytes encoded as 64 hex characters) through the approved configuration process. That process and any service recreation require separate deployment authorization.

### Inspect

```json
{"type":"report","orderId":"INTERNAL_ORDER_ID"}
```

Omit `orderId` for the 50 most recent orders; specify it to inspect an older customer receipt. The private report includes order/provider identities, attempts, review evidence and recent operator receipts, but no player identity fields or secrets. Treat even pseudonymous financial references as restricted operational data.

### Recover a missed IPN or uncertain invoice creation

First try the provider's authenticated dashboard resend-IPN function. For a missing invoice ID after uncertain creation, or a failure that needs explicit re-verification, obtain the payment ID, invoice ID, merchant order ID, environment and original USD price from the authorized provider dashboard/support. Verify that they belong to this merchant. Do **not** create another invoice or charge the customer again just because the original URL is missing.

```json
{
  "type":"recover",
  "requestId":"UNIQUE-STABLE-REQUEST-ID",
  "reference":"SUPPORT-TICKET-ID",
  "orderId":"INTERNAL_ORDER_ID",
  "expectedMode":"live",
  "expectedCents":1000,
  "expectedInvoiceId":"PROVIDER_INVOICE_ID",
  "paymentId":"PROVIDER_PAYMENT_ID"
}
```

Use `sandbox` for sandbox orders. Numeric identities must be real positive decimal strings in the action. `expectedCents` asserts the existing price; it cannot change it. The running server GETs the payment itself, revalidates inside its transaction, and binds a previously unknown invoice identity only when all saved and provider facts match. It credits only a genuinely eligible finished payment. No arbitrary caller-supplied payment payload is accepted.

On timeout or lost response, inspect the same order and retry **the identical request ID and content**; never invent a replacement ID just to force execution. Mismatched invoice, mode, price, identity, due, unsupported asset or deleted recipient is not an invitation to edit production data. Escalate to provider support.

A supported alternate coin on a newly verified attempt is accepted when provider invoice/order/USD identity matches. A currency change on the **same previously verified attempt** is held. After documentation/support confirms it, an explicitly authorized recovery may add `"approveCurrency":"btc"` (actual canonical code). This cannot bypass price/identity/network/underpayment checks. Contradictory due changes in the same asset remain held rather than inventing a new exchange rate.

Recovery is not guaranteed to reconstruct a lost checkout URL. A waiting order can remain without a URL; obtain the original hosted invoice from the provider instead of constructing a payable URL locally.

### Open a dispute review

Use the same order/price/mode assertions plus `type: "open_dispute"`, a new stable `requestId`, `reference`, and an already known `paymentId`. This records a case, not a chargeback or withdrawal. An open dispute blocks automatic credit of an unpaid order. If money was already credited, it is preserved for manual review.

### Record a review decision

```json
{
  "type":"resolve_review",
  "requestId":"UNIQUE-STABLE-DECISION-ID",
  "reference":"SUPPORT-TICKET-ID",
  "orderId":"INTERNAL_ORDER_ID",
  "expectedMode":"live",
  "expectedCents":1000,
  "caseId":"CASE_ID_FROM_REPORT",
  "expectedEvidenceHash":"CURRENT_HASH_FROM_REPORT",
  "resolution":"reviewed_no_change"
}
```

Alternative resolution: `external_refund_reported`. Obtain authorization and provider evidence before choosing it. Neither resolution sends a refund, removes diamonds, changes Premium or adjusts revenue reports. A refund's verified status remains visible in customer payment history even after review. Changed evidence invalidates a stale decision precondition; previous evidence/decisions remain retained. Reviewed validation failures still require successful recovery to clear halted reconciliation.

## Verification contract and provider questions

Responses are syntax/size bounded and parsed without losing numeric decimal lexemes. Exact nonnegative decimal arithmetic compares USD price and crypto due/paid values; booleans, unsafe in-memory numeric IDs, malformed amounts and nonpositive dues are rejected. Provider response, not IPN status or browser redirect, is authoritative.

Supported canonical codes identify the network (e.g. `usdttrc20`, not generic USDT). Unsupported assets or contradictory explicit network metadata are held. `pay_network` validation is defensive when present; its availability and naming are not asserted as a documented required field. Outcome/payout currency must not be confused with the payer's currency.

Before any live approval, obtain provider-backed fixtures/documentation for:

- Hosted invoice currency switching, `pay_amount`/`actually_paid` units, numeric serialization and stable invoice/order binding.
- Same-payment changes versus child/repeated payments (`parent_payment_id`, `payment_extra_ids`), underpayments manually marked finished and refunds/partial refund status/amount fields. The current code does not recursively fetch arbitrary child IDs or infer refunded USD amounts.
- Null invoice/order fields: these are not accepted for this hosted-invoice integration. Provider-supported alternatives need reviewed binding rules, not relaxed identity checks.
- Actual callback signature encoding, retry count/timeouts and delivery through approved ingress. Synthetic HMAC tests do not prove an actual provider callback.
- Merchant/jurisdiction/product/market eligibility, KYC/KYB, account key permissions, limits, custody/settlement wallet/network and fees, as already listed in the audit.

No provider requests, live callbacks, credentials checks, real payments or external refund executions were made during Stage 1. Sandbox interaction, provider contact, production configuration/deployment, any real canary or money movement still require the owner's explicit authorization.

## Repeat isolated tests

Use Node.js 24 and an installed **embedded PostgreSQL 17** module. From the repository:

```sh
node scripts/test-payments-isolated.mjs /absolute/path/to/embedded-postgres/dist/index.js
```

Windows PowerShell uses the same command with the installed module's absolute Windows path. The launcher creates a new random loopback PostgreSQL cluster/database and evidence directory every run, strips inherited provider/production configuration, blocks external HTTP and runs only synthetic payment/economy fixtures. It does not launch the game, Docker, Cloudflare, WSL or a second settlement writer. It stops its own PostgreSQL on completion and retains task-specific synthetic temporary files. Tests must report PostgreSQL 17 and zero skips. Do not point individual test environment variables at an existing database.

Launch readiness is **not** established by these tests. Required next gates remain provider approval, actual sandbox interoperability, representative-world callback/commit latency/backlog measurement, staffed monitoring/reconciliation, reviewed refund/accounting policy, and separately authorized deployment/canary procedures.
