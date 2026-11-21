# NOWPayments setup for pvpworld.online

**Current lifecycle controls and authorized recovery:** see [PAYMENT-LIFECYCLE-RUNBOOK.md](PAYMENT-LIFECYCLE-RUNBOOK.md). This older setup overview does not authorize activation; provider eligibility and external acceptance checks remain blocking. Ubuntu uses `/srv/pvpworld/config/runtime.env`, not the historical Windows file below.

Code is installed but payment acceptance defaults OFF. Never put keys in chat,
browser JavaScript, screenshots, or a public repository.

## 1. Configure NOWPayments

Add your Exodus **USDT TRC20** address under Settings → Payments → Payout wallets
(the withdrawal whitelist is separate). Select USD pricing. For payouts directly
to Exodus, disable Custody. Keep payment covering 0% and underpayments Partially
Paid. Checkout accepts manual USD amounts ($0.01–$100,000) with two decimal places for
the same number of diamonds; fees
are absorbed by the merchant (`is_fee_paid_by_user: false`). Supported currencies and table minimums are configured in assets/payment-rules.js.
The server checks merchant availability, live NOWPayments minimums for conversion
to USDT TRC20, and USD estimates. Cached quotes live for 30–60 seconds and
checkout always checks eligibility. The higher of table/live minima applies.
Minimums are also enforced by hosted checkout; do not send below the
invoice's displayed amount. Overpayment grants only the ordered diamonds; review
extra payments/refunds manually in the provider dashboard.

Generate one API key and one **IPN secret** in Instant payment notifications.
Use ordinary JSON payment notifications. Set the callback URL to:

    https://pvpworld.online/api/payments/nowpayments/ipn

Enable recurring notification retries. Cloudflare must allow provider POSTs to
this exact endpoint without a browser challenge or Cloudflare Access login. It
uses HMAC authentication, not a browser session. Other game APIs keep their normal
session and origin checks. The PC, Docker and Cloudflare Tunnel must stay running.

## 2. Put secrets in your local configuration

Open **deploy/.env** in Notepad; keep all existing database/domain settings.
Fill the four entries (no angle brackets or literal placeholder text):

    NOWPAYMENTS_ENABLED=0
    NOWPAYMENTS_MODE=live
    NOWPAYMENTS_API_KEY=your_actual_api_key
    NOWPAYMENTS_IPN_SECRET=your_actual_ipn_secret

The key labelled Public key is not needed. Neither your Exodus seed phrase,
private key, NOWPayments password, nor payout API credentials are needed.

In PowerShell:

    # Run from the project root:
    Set-Location .\deploy
    $env:Path += ";$env:LOCALAPPDATA\Programs\DockerDesktop\resources\bin"
    docker compose up -d --no-deps game
    docker compose exec game node scripts/check-payments.mjs

The checker contacts NOWPayments to test the API key without creating an invoice
or moving funds. It checks presence of the IPN secret, not whether that secret is
correct. Do not share `docker compose config`, environment dumps or secret values.

## 3. Enable and verify

A successful API-key checker is insufficient for live activation. Follow the
staged acceptance gates in the lifecycle runbook: provider approval, synthetic
and sandbox validation, representative-load callback testing, reviewed refund
operations and explicit deployment/live-canary authorization. Do not enable
checkout solely because credentials are present.

The first-ever deposit can receive a 50% bonus capped at 100 diamonds; a $10
payment can therefore credit 15 diamonds, rather than the historical 10-only
expectation. Verify the exact saved paid/bonus breakdown and no duplicate award.

To pause new checkout while preserving existing settlement, checkout must be 0,
settlement explicitly 1 and emergency stop 0. An emergency stop of 1 stops both.
These controls require an approved service recreation; do not execute one during
local development. Reconcile historical orders before changing credentials.
Database backups must include payment records, wallets and ledgers together.

## Behavior and recovery

Orders are stored in PostgreSQL world_records (kind paymentOrders), with an
operational SQL view payment_order_report. Order creation precedes the provider
request. Unique request IDs prevent retry-created invoices. Provider timeouts
leave a creation_unknown order; don't pay again until checking payment history
with support. Unknown creation cannot automatically recover the invoice URL. The local operator API can bind a verified payment/invoice after checking saved price and identities; see the lifecycle runbook.

Signed notifications are durably saved, then the server fetches payment status
from NOWPayments. It checks order ID, invoice ID, payment ID, USD amount, finished
status, and actual amount received. Credit and order settlement commit together.
Retries never credit twice within the existing single authoritative writer. No browser redirect can grant diamonds.

Notifications normally reconcile within 15–75 seconds, plus blockchain/provider
confirmation time. If notifications were missed, use NOWPayments' resend-IPN
function. Known payment IDs retry automatically after downtime. An order with no
received notification cannot be discovered by the current background checker.

Refunds, disputes and extra deposits create durable review cases and require manual decisions; the game never
automatically sends refunds or withdrawals. Refunding an already fulfilled order
does not automatically remove spent diamonds. Sandbox mode uses separate sandbox
credentials and never credits real diamonds. Live and sandbox order modes cannot
be mixed. Diamonds are nonwithdrawable virtual currency.

Official references:
- https://documenter.getpostman.com/view/7907941/S1a32n38
- https://nowpayments.zendesk.com/hc/en-us/articles/21395546303389-IPN-and-how-to-setup


## First real deposit offer

The first successfully credited real payment grants 50% bonus diamonds, capped at
100 additional diamonds. Examples: $20 gives 20 purchased + 10 bonus; $200 gives
200 purchased + 100 bonus. Bonus accounting rounds down to the nearest 0.01 diamond.
The entered USD amount is the amount invoiced; the gift never adds a charge.
Existing real-payment history excludes repeat eligibility; referral/test credits
and unfinished/sandbox payments do not consume the offer. This is a first-ever
payment offer, without retroactive awards on payments already credited before
launch. It has no countdown or expiry date.

Paid credit, bonus credit, firstRealDeposit marker and order bonusCents commit in
the same transaction. Repeated notifications and concurrent orders cannot award
it twice. The first live order settled by the game consumes the offer. All diamonds
remain nonwithdrawable. Order history shows the purchased amount and actual bonus.
