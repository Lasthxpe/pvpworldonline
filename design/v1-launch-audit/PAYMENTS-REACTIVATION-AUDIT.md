# Payments reactivation audit

**Date:** 21 November 2026. **Decision: NOT READY for live checkout.**

The existing NOWPayments integration is worth retaining. Its payment-to-wallet transaction and server-side verification are substantially better than a redirect-based credit system. Reactivation nevertheless requires provider eligibility confirmation, fixes to outstanding-payment handling and operational reconciliation, and a real signed-provider acceptance check after separate authorization. Merely changing the enable flag is insufficient.

## 1. Scope and evidence

Reviewed local HEAD `34c13922ed50e0ee88dd8f53d0cf67d0cdd875e5` with existing uncommitted work preserved. Main paths: `backend/payments.js`, `server.js`, `backend/runtime.js`, `backend/store.js`, `economy-core.js`, `economy-rules.js`, `assets/payment-checkout.js`, `assets/payment-history.js`, `assets/payment-rules.js`, first-deposit rules, payment/commerce tests, migration 009, commerce analytics/admin routes, published payment policy and Linux deployment configuration/documentation.

Read-only production inspection printed only configuration flags, credential-presence booleans, file permissions and container health/identity. No production database queries, provider-authenticated requests, callback submissions, invoice creations, service changes or transactions were performed. Source conclusions apply to the local candidate; the production image digest was observed, but payment-module byte parity with that image was not established.

Local evidence, ignored by Git, is in `reports/payment-audit-20261121/`: redacted runtime observations, `audit.test.mjs`, `run-isolated.mjs`, `tests.tap`, and `test-summary.json`. Only this report and audit tooling were added; application, deployment configuration and migrations were not changed. Existing performance candidates remain separate and uncommitted.

## 2. Exact disable cause

Both `/srv/pvpworld/config/runtime.env` and the running `pvpworld-game-1` environment explicitly contain **`NOWPAYMENTS_ENABLED=0`**. This is an intentional configuration gate, not a detected API outage or an automatic provider rejection. `paymentConfig()` reads it at initialization. Checkout is unavailable because `Payments.create()` and quote operations reject while disabled. **The same flag also stops IPN acceptance and reconciliation.**

Observed at 12:31 and 12:37 UTC: live mode, API-key presence true, IPN-secret presence true, correct public origin, test credits disabled, runtime file mode 0600/UID 1001. Container remained healthy, with the same image, start time and zero restarts throughout the audit. Credential presence does not establish validity, merchant approval, payout settings or callback authenticity.

The Linux example deliberately defaults checkout off. The migration documentation requires separate approval before restoring live payments. This explains the deployment's safe default; the historical reason the owner left this particular flag off is not independently documented by the observation. Do not replace that distinction with an invented provider failure.

## 3. Provider eligibility is a blocking external question

NOWPayments' currently linked terms, updated 19 October 2026, list EU, UK, US, UAE and Russian Federation residents/citizens under prohibited jurisdictions. Israel is not expressly listed; this is not account approval. The merchant/customer scope and any account-specific contract need written clarification. [Current provider terms, section 15](https://nowpayments.io/doc/fd-tos.pdf?v=1.6).

For this Israeli individual business, the owner must obtain written confirmation of merchant eligibility, permitted payer markets, required verification and approval of nonwithdrawable game currency, Premium, gifts and other actual products. A Russian-language interface or Moscow map does not establish a customer's residence or citizenship. “Worldwide” sales cannot be assumed compatible. Do not bypass restrictions; if intended markets are unsupported, keep checkout off and evaluate an authorized provider for those markets.

Suggested owner inquiry, **not sent**:

> We operate PvP World Online, an Israeli individual business selling nonwithdrawable in-game currency and digital game benefits, including Premium and gifts. Please confirm our merchant eligibility and required KYC/KYB, approved product categories and permitted customer jurisdictions. Please explain whether section 15 applies to merchants, payers or both, including Russian, US, EU, UK and UAE customers. Please confirm our account's applicable contract, supported settlement asset/network, fees, invoice/repeated-deposit behavior, refunds and callback retry/replay facilities. We need written approval before enabling checkout.

## 4. Existing architecture and what works

1. An authenticated player selects a manual USD amount and crypto network. Amounts become integer USD cents; the client cannot set product entitlements or grant diamonds.
2. The server validates supported coins, live merchant availability, estimated exchange rate and minimum payment. It uses the higher of a static configured coin floor and the provider's current minimum, with upward USD rounding. Quotes are cached briefly.
3. A player/request ID creates a durable `creating` order before calling POST `/invoice`. Concurrent duplicate requests share one in-flight creation; retries bind to original amount and coin. A provider timeout retains uncertainty rather than automatically creating another payable invoice.
4. The provider hosts payment collection. HTTPS invoice links are restricted to NOWPayments hosts. Success/cancel redirects do not credit anything. A browser cancel is not proof of on-chain cancellation.
5. An IPN must have a valid canonical JSON HMAC-SHA512 signature. Comparison is timing-safe. Only known orders in the configured environment are accepted. Notification capture goes through the authoritative runtime and commits before HTTP acknowledgement.
6. The reconciler independently GETs `/payment/{id}`. Only verified `finished` payments with matching payment/order/invoice IDs, USD price and sufficient actual coin payment can credit. A signed `finished` IPN alone is insufficient.
7. Diamond credit, first-real-payment marker/bonus and paid-order marker share the world transaction. Duplicate notifications and settled-order retries do not award again. Sandbox settlement does not grant real diamonds.
8. Shop purchases separately debit diamonds using server catalog prices and idempotent purchase requests. Premium/boost time extends from the later of now or the existing expiry. Purchases and entitlements persist; a top-up does not automatically spend the balance on the originally selected item.

The v1 invoice, currency, minimum, estimate and payment-status endpoints remain documented. No wholesale SDK or provider replacement is justified by endpoint compatibility alone. Exact current merchant response schemas, network switching, sandbox behavior and actual account permissions remain unverified. [Official API description](https://nowpayments.zendesk.com/hc/en-us/articles/21345824322717-API-and-endpoint-description).

## 5. Confirmed defects and operational gaps

| Priority | Finding and consequence | Smallest safe correction or control |
|---|---|---|
| Blocker | Checkout kill switch also rejects legitimate IPNs with 503 and skips settlement. Existing payable links survive the switch. | Separate **new invoice creation** from **existing-order verification/settlement**. Keep an explicit emergency all-processing stop. Preserve credential/environment binding for old orders. Test checkout-off delivery and rollback. |
| Blocker | After `creditedAt`, `check()` exits. A later signed refund is stored as an event but never verified or represented financially. Public history still says credited. | Add a durable reviewed refund/dispute case and verified provider status after credit. Preserve original credit and record compensating decisions; never erase the original receipt or blindly subtract money already spent/gifted. Manual refunds are acceptable initially with a restricted audited procedure. |
| Blocker | Reconciliation errors are swallowed. No payment-specific alert, pending-age alarm or durable error classification exists. | Record sanitized error class, attempts, last success and next retry; expose queue age/count and settlement mismatches. Alert on failed auth, repeated 429/5xx, refund/review cases and old funded orders. No credentials/raw customer payloads in logs. |
| High | An invoice with no accepted IPN has no payment ID; `reconcile()` cannot discover it. Provider timeouts/process death can also strand `creation_unknown`/`creating` orders. | Provide a controlled recovery procedure: obtain provider evidence by invoice/order ID, replay the signed IPN or bind a verified provider payment ID to the saved order, then use the existing settlement path. Never issue manual diamond credit as a shortcut or blindly retry invoice creation. |
| High | Verification does not validate `pay_currency` or explicitly bind the units in `actually_paid`/`pay_amount` to the verified invoice payment attempt. A synthetic mismatched coin was accepted. | Obtain real contract fixtures, then validate canonical currency/network and unit consistency. If hosted checkout legitimately permits coin changes, validate the actual provider attempt rather than rejecting every change against the original preselection. Use precise decimal comparison; fail to review for inconsistent fields. This is a validation gap, not evidence that a player can forge the authenticated provider response. |
| High | A second genuinely paid attempt on an already fulfilled invoice receives no additional entitlement and no automatic exception case. Checks are capped at 20; recent notification events at 30. | Keep one fulfillment per order, but persist an extra-payment review case and reconcile/refund excess under an explicit policy. Agree repeated-deposit settings with the provider; tell customers not to reuse addresses. |
| High, unmeasured | IPN persistence uses the same authoritative FIFO and full-world commit machinery as game commands. Queue delay can exceed provider response deadlines. | Measure signed callback durable-ack latency under representative load and retry storms before launch. Preserve durable acknowledgement. Introduce a narrowly scoped durable inbox only if measurements establish necessity; do not acknowledge uncommitted notifications. |
| Medium | Failed attempts retry at fixed intervals, without shared provider throttling/backoff or meaningful 401/429 differentiation. | Bounded global concurrency/rate limits and jittered retry; honor provider retry guidance. Avoid one bad attempt indefinitely obscuring other attempts. |
| Medium | Price integrity is good for USD cents, but crypto comparisons use JS floating point and provider IDs are accepted after generic string conversion. | Test coin decimal edges, unsafe numeric IDs, missing fields, wrong assets and provider manual partial-payment completion. Keep IDs as validated strings and reject unsafe numeric representations. |
| Medium | Static minima and a fixed `usdttrc20` settlement target may not match actual current account settings. | Verify supported pair/network and actual settlement configuration; update only demonstrated mismatches. Do not promise an exact shortfall can always be topped up below a network's minimum. |
| Medium | Player settlement checks existence, not account-deletion lifecycle. | Define deleted/pending-deletion handling: a durable support/refund case instead of an unreachable balance. Preserve legally required transaction evidence with appropriate access/retention. |

The first five rows were reproduced with isolated characterization tests. Passing those tests means the gaps are confirmed, **not fixed**. No automatic refund or new persistence mechanism was implemented during this audit.

### Timing and notification ordering

The server polls every 15 seconds, selects up to five due orders, and waits at least a minute between attempts per order. Provider calls have 12-second timeouts. “15–75 seconds” in current documentation is a nominal case, not an SLA: provider time, backlog, authoritative queueing and failures can extend it considerably.

Credited orders are protected from old waiting/failed/finished replays by their committed marker. Uncredited attempt status can move backward with later stale results; there is no complete provider timestamp/version state machine. Financial safety comes from final authenticated verification plus the transactional credit guard, not a general guarantee of monotonic status history. Late payment of a 24-hour archived invoice is intentionally still eligible: archiving is a presentation choice, not provider cancellation.

Provider documentation calls for signature verification and an endpoint response within 3 seconds, without browser authentication or firewall obstruction. The implementation matches the basic signature model; a genuine provider fixture and loaded-network test are still required. Current public ingress policy was not changed or certified. [Official IPN requirements](https://nowpayments.zendesk.com/hc/en-us/articles/21395546303389-IPN-and-how-to-setup).

## 6. Financial records, refunds and administrator reconciliation

Migration 009 exposes `payment_order_report` over durable payment orders. Wallet/currency ledger entries and commerce purchase receipts provide useful reconciliation evidence. The admin dashboard is an authenticated marketing/commercial report, **not** a payment recovery console. It has no refund authorization, order/payment linking, replay or case workflow.

Exactly-once conclusions rely on the existing single authoritative runtime and its persistence barriers. There is no dedicated database unique constraint on provider payment identity; horizontal writers or an independently introduced payment worker would require explicit ownership/uniqueness design. This audit does not authorize a second settlement writer. Live pending-order counts, historic reconciliation differences and merchant balances were not queried, so no claim is made that the existing production backlog is already reconciled.

Commercial reporting calculates real deposit revenue separately from diamond spending, correctly avoiding double-counting. It can read refund/chargeback/fee fields, but the current payment workflow does not populate those facts. Consequently a provider refund may leave gross revenue and support history misleading, while missing fees keep net revenue provisional. Reports must distinguish booked gross, bonus liability, verified refunds, processor fees, payout proceeds and unresolved differences.

Before launch, create a restricted reconciliation procedure/export with: internal order ID, mode, provider invoice/payment IDs, original USD amount, actual asset/network/amount, verified status, timestamps, credited paid/bonus amounts, refund/review case and payout evidence. Join wallets/ledger/receipts without exposing player identities in general marketing reports. Reconcile provider-versus-game totals daily initially; investigate both paid-but-uncredited and credited-but-not-provider-paid differences. Never offer a marketing administrator a general-purpose balance editor.

Refund procedure: verify ownership/payment, assess unused purchased diamonds and already delivered benefits/gifts, lock concurrent spend if necessary, obtain an authorized decision, execute the refund through the approved provider route, then durably record the provider reference and compensating ledger/entitlement decisions. Retry using the same case identity. Record partial refunds and failed refunds distinctly. Bonus diamonds are not refundable purchased principal; their handling must be explicit. Avoid negative balances or confiscating a gift recipient's unrelated purchases without a defined policy.

Crypto has no ordinary card chargeback mechanism, but that does not remove fraud, stolen-account claims, provider freezes, refund rights, off-ramp disputes or risks from any future card-funded route. Do not enable unsupported payment methods by assumption. Require provider-approved limits/review thresholds, secure account recovery, anti-abuse monitoring and support access to evidence. Existing checkout permits guest accounts with an account-linking advisory; decide whether a recoverable verified account should be required before real purchases.

## 7. Secrets and operational security

Production secrets are externally configured in a restricted runtime file, not returned by payment status APIs. HMAC comparison and generic provider errors avoid several common leaks. The audit did not export credential values. The old checker script performs an authenticated merchant-coins request and proves only API-key acceptance, not IPN-secret correctness; it was deliberately not executed here.

Remaining requirements: confirm credentials belong to the intended merchant/live environment and can read historical orders; verify webhook/dashboard settings; keep old pending orders accessible during rotation; restrict admin/reconciliation access; prohibit provider bodies, wallet addresses and authorization headers in generic logs; protect encrypted backups containing commercial records. A payout whitelist entry alone does not prove an invoice settlement wallet is configured. Confirm settlement wallet/network, custody behavior and control of that wallet in the provider dashboard.

Do not put merchant email/password credentials into the application just to implement payment-list recovery. Prefer provider-supported replay/manual export and narrowly scoped tooling. Validate the minimum necessary permissions if a recovery API requires additional authentication.

## 8. Customer disclosures and legal/commercial completion

The published Russian policy already identifies the seller/support, explains nonwithdrawable diamonds and digital benefits, states a voluntary refund process and preserves mandatory consumer rights. Checkout shows USD amounts and first-deposit bonus calculations; purchase value must remain distinguishable from cash redeemability.

Required review/corrections:

- Replace the overly broad fee promise in checkout with accurate processor-fee treatment and a clear warning that the customer's sending wallet may charge its own network fee. Verify account-specific pricing and conversion/spread before promising a net amount. [Current provider pricing](https://nowpayments.io/pricing).
- Keep base purchased diamonds, promotional diamonds and the 50%-up-to-100 bonus visibly separate. No fabricated scarcity, automatic paid renewal, or promise that $1 of purchase value is withdrawable cash. Show duration, restrictions, final price, network and delivery conditions before confirmation.
- Have Israeli counsel classify currency, consumable digital content and continuing Premium services and approve cancellation channels/deadlines. The official Israeli guide distinguishes distance-sale rights and exceptions for computer information; a blanket classification of every purchase as nonrefundable is not established by this audit. [Israeli consumer authority guide](https://www.gov.il/BlobFolder/generalpage/information-olim-consumerism/he/smart-consumerism-en.pdf).
- If EU consumers will be lawfully served through an approved provider, review real-money equivalent item pricing, withdrawal rights and express digital-delivery consent/acknowledgement where applicable. Login acceptance is not automatically purchase-specific consent. The CPC principles address transparent real-money pricing, leftover currency and consumer withdrawal rights. [CPC virtual-currency principles](https://commission.europa.eu/document/download/8af13e88-6540-436c-b137-9853e7fe866a_en?filename=Key%20principles%20on%20in-game%20virtual%20currencies.pdf).
- Ask the accountant to confirm Israeli receipt/bookkeeping obligations, crypto valuation, exchange gains/losses, VAT status/threshold and any cross-border obligations. Osek patur is not a general exemption from all tax on revenue. Do not reuse the historical user-supplied threshold as verified current tax advice.
- Establish a durable customer receipt/order confirmation and support case reference; the last-20-order UI is not complete financial history or an accounting receipt system. Verify support mailbox operation and refund handling SLA in practice.

This is an engineering assessment with identified legal approval tasks, not legal certification or authorization to sell worldwide.

## 9. Isolated validation performed

**49 tests passed, 0 failed, 0 skipped**, using **Node.js 24.22.3 and actual PostgreSQL 17.12**. A new random loopback port, fresh temporary cluster/database and generated synthetic-only password were used. No production connection strings were inherited by the test database. All provider interactions were supplied fake fetch functions. PostgreSQL was stopped afterward; private synthetic cluster files were retained under the task-specific temporary directory.

Executed payment unit/PG suites, first-deposit, gifting unit/PG, monetization and eight new audit tests. Coverage includes HMAC/tampering, ID/amount/currency mismatch, pending/partial/sandbox non-credit, concurrent invoice retries, uncertain creation, old invoice payment, exactly-once restart behavior, first-deposit eligibility/cap, gift persistence and purchase rollback. New PG coverage injected failure immediately before COMMIT after transaction writes: order, wallet and ledger all rolled back; retry credited once; Premium purchase and duplicate purchase request retained the same entitlement and balance after reopening the store.

Five characterization cases reproduce the disabled-IPN gate, ignored post-credit refund, missing coin validation, undiscoverable missing-IPN order and invisible reconciliation error. Additional cases confirm that two finished attempts do not double-credit one order and old status replay cannot re-award credit.

An initial audit assertion counted both purchased and bonus currency ledger rows as one. It was corrected to filter purchased currency, matching the existing ledger model; application code was not changed to satisfy the assertion. The final run is green. Test success does not prove live provider signature interoperability, actual settlement, load latency or legal eligibility. No browser visual redesign was needed or performed.

To repeat locally on this workstation, run the configured Node 24 executable on `reports/payment-audit-20261121/run-isolated.mjs`. Its embedded PostgreSQL module path is explicitly local test tooling, not a deployment dependency. It does not launch the game or Docker, and does not connect to production.

## 10. Smallest safe reactivation plan and ownership

| Stage | Engineering/configuration work | Owner/provider intervention | Exit criterion |
|---|---|---|---|
| 0: eligibility | Leave live checkout off; retain present evidence. | Written merchant/product/market approval, KYC/KYB, applicable contract; counsel/accountant review. | Intended sales markets and product offer are demonstrably allowed. Otherwise change provider strategy before implementing activation. |
| 1: narrow code repair | Separate checkout gate from settlement; add verified refund/extra-payment cases, error telemetry and controlled missing-IPN recovery; validate actual payment currency/decimal contract. Reuse current transaction/entitlement code. | Agree refund and extra-payment policy, review limits and support ownership. | Synthetic restart, replay, rollback, out-of-order, extra-payment and refund-case tests pass without duplicate awards or unauthorized clawbacks. |
| 2: configuration readiness | Validate live/sandbox separation, credential presence/ownership, origin, callback route, settlement pair, approved limits and test-credit-off. Update Ubuntu runbook; do not apply during audit. | Dashboard API/IPN verification, wallet/payout configuration and fees. Keep secrets entered privately by owner. | Read-only credential checks pass after authorization; provider settings and pending-order reconciliation documented. |
| 3: isolated provider validation | Use a separate sandbox environment with no real wallets/accounts. Test genuine signed callbacks, retries, failure recovery and representative load. | Supply sandbox credentials privately and enable documented test notification facilities. | HMAC fixtures match provider; durable IPN ack p99 below 3 seconds at agreed load, no silent loss, bounded queues and observable failures. |
| 4: controlled launch approval | Prepare exact revision, backup/rollback readiness, settlement-only kill switch and monitoring. No deployment in this audit. | Approve deployment and, separately, a small live canary purchase/refund if needed after eligibility is resolved. | Authorized end-to-end live evidence proves one credit, restart durability, provider payout and refund recording; owner signs off before broader checkout. |

Do not blindly set `NOWPAYMENTS_ENABLED=1` now. After the code split, new-checkout and settlement flags will have different roles; document the final names and values from the reviewed implementation rather than inventing operator commands today. Existing pending invoices must be accounted for before credential changes or reopening sales.

### Explicit real-payment acceptance criteria

1. Provider written approval covers this merchant, product mix and every enabled customer market; incompatible markets cannot create an invoice. Legal/receipt/refund policies are approved and visible.
2. A verified signed callback and authenticated provider GET match saved order, invoice, payment identity, USD price, actual currency/network and adequate decimal amount. Invalid/mismatched evidence creates no entitlement.
3. Duplicate, concurrent, delayed and out-of-order delivery, process restart and a failed SQL commit never duplicate credit or lose a verified payment. Unknown commit outcomes fail closed and recover via durable records.
4. Disabling new purchases still accepts and reconciles previously issued invoices. Missing-IPN and uncertain-creation cases have a tested, audited recovery route; late and additional deposits become explicit review cases.
5. Paid/bonus balances, first-deposit award, ledger, order marker and Premium/gift delivery survive restart and reconcile exactly. Customer history/receipts retain original purchase and subsequent refund facts.
6. Refunds, partial refunds, unavailable/spent balances and gifts have an authorized idempotent procedure. No unreviewed balance edits or automatic deletion of financial evidence.
7. Provider 401/429/5xx, malformed replies, callback rejection and funded-but-uncredited ageing trigger actionable sanitized monitoring. Measure notification-to-credit independently of blockchain confirmation; proposed healthy target is under 90 seconds with a five-minute funded-order alert, subject to an agreed traffic/load test rather than a claim already proven.
8. Callback durable acknowledgement meets provider timing at agreed peak and retry load; reconciliation remains bounded and does not compromise authoritative gameplay transactions.
9. Live keys, settlement network/wallet, callback path, test-credit disablement, restricted admin access and restore-ready backups are verified. Any real acceptance transaction requires a separate explicit authorization.

**Conclusion:** audit complete; core integration reusable; isolated financial invariants tested. **NOT READY FOR LIVE PAYMENTS** until provider eligibility, the identified recovery/reconciliation gaps and external acceptance checks are resolved. Production remains unchanged.
