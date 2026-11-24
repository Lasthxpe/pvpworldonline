# Isolated Coinremitter TCN lab

This is an experimental candidate based on `7a35eea97a20cfb039722211583b2992c506b20a`.
These tools remain isolated from the live game. The reviewed production adapter
is now wired into `server.js` but stays disabled without private authority,
configuration and an explicit start permission. See `PAYMENT-INFRASTRUCTURE.md`.
The TCN lab cannot fulfill real purchases. No withdrawal, transfer or payout API
is implemented by either integration.

## Boundaries

- Node.js 24; disposable loopback-only PostgreSQL 17; randomly named test database/world.
- Actual Engine, Runtime, PostgresStore, wallet and command-receipt transaction infrastructure.
- No world snapshot, production database URL, production account or simulation timer.
- The account is `tcn-synthetic`; all TCN grants are synthetic non-withdrawable credits, never real purchases or first-deposit bonuses.
- Default controls are off. The interactive launcher forces **observation only** even after credentials are supplied.
- The HTTP receiver binds an ephemeral port on `127.0.0.1`. No tunnel is started.
- Stop retains synthetic database/evidence files; it does not delete any production or existing evidence.

## Required private configuration

Only use a dedicated **TCN** wallet, with API access enabled and **API withdrawals disabled**.
Never paste credentials into chat, Git, a command argument or a dashboard screenshot.

| Process variable | Meaning |
| --- | --- |
| `COINREMITTER_TCN_API_KEY` | Dedicated TCN wallet API key |
| `COINREMITTER_TCN_API_PASSWORD` | Dedicated TCN wallet API password |
| `COINREMITTER_TCN_WALLET_ID` | Expected TCN wallet ID |
| `COINREMITTER_TCN_MERCHANT_ID` | Expected merchant ID |
| `COINREMITTER_TCN_NETWORK` | Exact `blockchain_network_name` from read-only wallet metadata; do not guess |
| `COINREMITTER_TCN_NOTIFY_URL` | Optional isolated HTTPS receiver ending in `/ipn`; leave empty for reconciliation-only experiments |
| `COINREMITTER_TCN_FIAT_PARAMETER` | Hypothesis selector: `fiat_currency` (default), or explicit `currency` for a separate experiment |
| `COINREMITTER_TCN_ENABLED` | Explicit `1` permits TCN invoice creation only |
| `COINREMITTER_TCN_SETTLEMENT` | Explicit `1` permits observation/checking; not permission for real-money settlement |
| `COINREMITTER_TCN_TEST_FULFILLMENT` | Default `0`; strict synthetic test grant only when explicitly `1` in a disposable lab |
| `COINREMITTER_TCN_EMERGENCY_STOP` | `1` refuses provider requests and financial work |

The wrapper reads key/password with hidden prompts, places them only in the process environment, clears ambient `NODE_OPTIONS` for the child, and restores prior process variables afterward. It never saves them. TLS certificate verification must be enabled.

If network/merchant/wallet metadata is not visible in the dashboard, perform a separately scoped read-only wallet probe with the credentials. Do not infer it from a coin logo or use a production environment to obtain it. The adapter exposes a read-only `wallet()` method; validate `coin_symbol === 'TCN'` and the expected wallet before using its network metadata.

## Run on Windows

For the supervised **single $1.00 observation-only connection**, use `scripts/connect-coinremitter-tcn.ps1` with verified Node 24, PostgreSQL 17 and a generated private progress path (the supervised setup launches it for you). Its hidden prompts ask only for the dedicated TCN wallet API key/password. It reads wallet ID and network through authenticated Get Balance. If that response has no merchant ID, it uses exactly the one authorized $1.00 invoice and obtains/verifies merchant identity through authenticated read-only Get Invoice. It does not create a separate discovery invoice or adopt a guessed merchant ID. The URL stays in the private terminal; the progress file contains only phase/observation flags and cents, never credentials or URLs. `status` checks that invoice; `create` is refused after the one invoice. All credits remain disabled.

In the dashboard, credentials belong to the selected TCN wallet's **Credential** tab (not the account login password). Keep API withdrawals disabled. No additional dashboard identifier should be needed when automatic discovery succeeds. If looking up an already-existing invoice instead, the dashboard's **Invoice/Invoices** list contains its non-secret Invoice ID; do not create another invoice merely for discovery.

Run from this candidate's root, not the original dirty development tree. Use the installed PostgreSQL **17** tool module, not the repository's PostgreSQL 18 development dependency.

```powershell
$node24Root = Join-Path $env:LOCALAPPDATA 'pnpm/store/v11/links/@/node/24.22.3'
$node24 = Get-ChildItem -LiteralPath $node24Root -Directory | ForEach-Object {
  Join-Path $_.FullName 'node_modules/node/bin/node.exe'
} | Where-Object {Test-Path -LiteralPath $_} | Select-Object -First 1
if (-not $node24) {throw 'Select an installed Node.js 24 executable before continuing'}
$pg17 = Join-Path $env:TEMP 'pvp-simulation-pg17-tools\node_modules\embedded-postgres\dist\index.js'
& $node24 --version
Test-Path -LiteralPath $pg17

# No credentials, provider access or real TCN required:
& $node24 scripts/test-coinremitter-isolated.mjs $pg17
& $node24 scripts/coinremitter-lab.mjs $pg17 --mock

# Actual TCN observation, with hidden credential prompts:
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/start-coinremitter-tcn.ps1 `
  -PostgresModule $pg17 -NodeExecutable $node24
```

The Node discovery command above describes the existing Windows test tooling without embedding a personal home directory. On another workstation use its verified Node 24 executable and platform-appropriate installed PostgreSQL 17 module. Those paths are not part of application configuration. Linux native execution of this new operator workflow has not been qualified.

The supervised launcher has completed one real exact-amount TCN payment observation and a fresh read-only connection retrieved the same Paid invoice. This does not qualify merchant identity, webhook delivery or automatic fulfillment. `--mock` is explicit; it is never selected after a provider error or missing credentials.

### Guided amount experiments

Minimum-aware update: the operator reports the TCN payment UI enforces a 1 TCN minimum. For underpayment, launch the private wrapper with `-Scenario underpayment -InvoiceCents 200`. It creates one USD 2.00 invoice, pins that exact price throughout authenticated checking and observation persistence, and still forbids credits. If the real provider reports 2 TCN due, pay 1 TCN once. Do not assume the conversion: check TCNExpected first. The older USD 1.00 underpayment attempts below did not establish underpayment. Existing-invoice recovery reads the pinned cents from this new run's metadata; historical runs without that field retain their USD 1.00 expectation. Invoice amounts are restricted to 100 or 200 cents in the supervised workflow.

The private `connect-coinremitter-tcn.ps1` launcher accepts `-Scenario underpayment` or `-Scenario overpayment` (default `exact`). Each invocation creates exactly one new USD 1.00 TCN invoice, with 24-hour expiry and credits disabled. Scenarios label evidence and show manual instructions; they never forge statuses or send funds. Run underpayment first. Keep the overpayment invocation separate until the first observation is recorded.

If the authenticated due amount is 1 TCN, manually use 0.5 TCN for underpayment and 1.5 TCN for overpayment, each on its own new invoice. Do not top up the underpaid invoice. If the provider page does not permit editing the payment amount, leave it unpaid and record that limitation. Do not use Withdraw, a real asset or an exact-payment simulation as a substitute. Hosted URLs stay in the private terminal.

Coinremitter documents Under Paid and Over Paid states in [its API documentation](https://sapi.coinremitter.com/docs). That does not prove its TCN user interface can generate both; actual authenticated responses must establish each outcome. Synthetic/mock tests of the guided modes establish isolation and safeguards, not provider behavior.

## Operator commands

### Existing-invoice recovery after merchant metadata failure

The first real TCN run created one $1.00 invoice and authenticated Get returned Pending with USD 1.00 / TCN 1.00000000 due. Strict local merchant-ID parsing then failed. HTTP success is not fulfillment, and the invoice must not be recreated.

The supervised `observe-existing-coinremitter-tcn.ps1` / `coinremitter-existing-console.mjs` path performs only read-only Wallet/Get Invoice operations. Supply the same wallet's credentials privately and copy the existing **Invoice ID** from the dashboard's Invoice/Invoices list. Do not click New/Create. The saved invoice/wallet fingerprints must match; a different invoice, wallet, coin or USD price is refused. The hosted URL appears only in the private terminal. Use `status` to check or `stop` to finish.

This observational path explicitly reports merchant qualification as incomplete rather than fabricating a merchant ID or relaxing the settlement verifier. It contains no game-store mutation, entitlement grant, Create Invoice or withdrawal operation. Original database and provider evidence are preserved. Its schema diagnostics record only field presence/types, not identity values or credentials.

The prompt is a private terminal. Its hosted URLs are needed to pay the test invoice; do not publish terminal transcripts. Share only the sanitized JSONL evidence.

```text
create 100 exact-usd-001
orders
check <order ID from create>
evidence
restart
check <same order ID>
stop
```

`create` takes **integer USD cents**: 100 means $1.00. Reusing a request ID with another amount is refused. An interrupted creation stays `creation_unknown`; repeating it does not create another invoice.

`recover <order ID> <provider invoice_id>` retrieves the invoice through authenticated Get Invoice and requires its merchant/wallet/custom references to match the original saved intent. It cannot accept a typed payment status, price or recipient.

`replay <order ID> Paid` and `replay <order ID> Pending` create deliberately untrusted synthetic callback hints. They are labeled `synthetic_replay` in the artifact and **are not provider payment evidence**. Repeat and reorder them, then `check` the order: only authenticated Get can supply financial facts.

`review <order ID> <case ID from evidence>` records an idempotent review acknowledgement, without granting or moving funds. A new authenticated check is still required, and inconsistent evidence still cannot qualify for a test grant.

`restart` drains and reopens the same isolated world/store/application objects without recreating invoices. It is not a host reboot or a production restart. `stop` closes the listener, timer, store and disposable PostgreSQL instance. Interrupted/uncertain COMMIT and process-restart recovery are separately tested in the automated PG17 suite.

## Real TCN experiment protocol

Record each result independently. Never relabel a mock result as a TCN experiment.

1. **USD parameter/precision qualification:** create separate invoices for 100, 101, 123 and 1000 cents using unique requests. Compare requested USD with `usd_amount`, `total_amount.USD`, `total_amount.TCN`, `amount`, conversion rates and paid amounts. Do not round them to make them agree. If testing the alternative parameter, use a new lab session with `COINREMITTER_TCN_FIAT_PARAMETER=currency`; do not silently retry the same unknown creation with another parameter.
2. **Exact payment:** create a fresh invoice and read the exact TCN amount from its hosted page. Pay only through Coinremitter's **TCN-only** testing interface. This implementation does not send coins or call Withdraw. Observe transitions before and after confirmations, compare each authenticated Get with received callbacks, and retain decimal strings.
3. **Underpayment:** use a separate invoice and a strictly smaller exact TCN amount if the provider's testing UI permits it. It must not grant currency. If the UI forces a predefined amount or auto-completion, record the limitation rather than inventing a transition.
4. **Overpayment:** use another invoice and a strictly greater amount if supported. It must remain an observation/review, not extra diamonds or an automatic refund. Record handling of the excess as observed; do not extrapolate wallet settlement behavior.
5. **Replay/reordering:** repeat `replay <order> Paid`, then `Pending`, and run `check`. For a genuinely received callback, compare its sanitized `invoiceHash`, status, amounts and confirmations with the authenticated Get artifact. A callback alone never grants, even if labeled Paid.
6. **Missing/interrupted notifications:** begin with an empty notify URL, complete a TCN invoice, and recover through `check`/the existing 15-second reconciliation timer. Then use `restart` and recheck the same order. No new invoice should be created. If a process crashes, retain evidence/private synthetic DB; do not start another lab and present that as recovery of the old order.
7. **Strict synthetic fulfillment:** the first real TCN run is observation-only. After inspecting an exact, internally consistent Paid response with complete confirmed history, a separate explicitly configured TCN lab may set `COINREMITTER_TCN_TEST_FULFILLMENT=1`. It still cannot grant real purchases, qualify a first real deposit, or alter production. Repeat checks/restarts and verify one test receipt and one test grant. Under/over/expired/cancelled/ambiguous evidence remains non-crediting.

If paying requires a real asset, a withdrawal API, production credentials or privileged production access, do not proceed. Record what the provider's TCN environment cannot reproduce. No operator command automates payments or refunds.

## Webhook access

Named test tunnel startup: the native connector-only diagnostic established an initial HTTP 530/1033 followed by a verified gateway about 5.3 seconds later. Stable mode now waits for connector registration and configuration delivery (45-second deadline), then permits bounded readiness waits for unmarked 530/1033 only. Other 530 codes, wrong markers or exposed operator endpoints remain fatal. The final public gate is still 404 plus the exact gateway marker. No invoice is created during these waits; do not install a Windows service or change the verified test route to work around normal startup.

Supervised callback test: use the private connector with `-WebhookTest -CloudflaredExecutable <absolute verified cloudflared.exe path> -Scenario exact -InvoiceCents 100`. The lab creates a temporary tokenless quick tunnel through a callback-only loopback gateway before the one invoice is created. Do not point it at the game or an existing named tunnel. The child receives no provider credentials, named-tunnel configuration or tunnel tokens. Only POST /ipn is forwarded; all operator routes return 404. `stop` closes the lab's own temporary tunnel and listeners.

Readiness requires a public 404 carrying the gateway's random marker. Windows DNS staleness can be handled only for temporary probe requests using Cloudflare DNS-over-HTTPS and hostname-verified TLS, without changing global DNS or provider resolution. A bounded DNS wait does not retry invoice creation. The private status JSON adds `untrustedWebhookHints`; this counts hints and does not authenticate the sender or grant diamonds. Keep the terminal open while paying the new invoice with TCN funds. Actual provider delivery remains unverified until correlated evidence is inspected.

Polling works without a public callback. To test actual provider notifications, the operator must supply an **isolated** HTTPS forwarder to the printed loopback `/ipn` port. No forwarder or routing change is performed by these scripts. Existing production `pvpworld.online` callback domains are explicitly rejected.

Only `/ipn` is the public callback path. It consumes bounded multipart data, rejects duplicate/file fields and marks already-bound invoices for verification. Operator endpoints require a private token and direct loopback without forwarding/Origin/Cookie headers; they must not be exposed through the forwarder. The terminal is the supported local operator interface, so the token is never printed or stored.

Before a public callback experiment, confirm the forwarder preserves the provider's multipart content and routes only `/ipn`. An unavailable callback does not prove a failed payment; authenticated polling remains necessary.

## Evidence and hypotheses

Evidence is retained under the candidate's ignored `reports/coinremitter-test-*/` folders. `run.json` marks mock versus credentialed mode. `observations.jsonl` allowlists status/code, exact USD/TCN decimal values, rates, timestamps, confirmation counts and hashed invoice/transaction/wallet correlation. API key/password, addresses, merchant IDs, custom references, raw URLs and arbitrary response fields are omitted. Console output is private and is not the shareable artifact.

Timestamp units, USD rounding, confirmation completeness, overpayment/expiry handling, callback retries and TCN fidelity remain hypotheses until observed. The strict prototype may hold a legitimate payment in review; do not relax it to make a test green. Real-wallet finality, fees, reorgs and refund economics require separate qualification before live integration.

## Quality and release status

The core's measured quality gates pass; the operator bootstrap has an explicitly reported branch-coverage gap. This is a controlled observation tool, not a production-ready payment release. The real TCN checklist and live-wallet decision are in `design/v1-launch-audit/COINREMITTER-EXPERIMENTAL-INTEGRATION.md` in the development workspace.
