# Referral operations

Players open **Пригласить друзей** from the main menu or **Игроки → Подключить друга**. Attribution is first-touch, valid for seven days, and applies only when a new character is created. Existing characters can invite friends but cannot acquire a new inviter. A relationship cannot be changed after creation.

## Rewards

Configured in `assets/referral-rules.js`:

| Milestone | Level | Distinct qualifying houses | Active play | Active days | Inviter diamonds |
|---|---:|---:|---:|---:|---:|
| Первые успехи | 5 | 50 | 15 min | 1 | 2 |
| Своя империя | 10 | 200 | 45 min | 2 | 3 |
| Надёжный союзник | 20 | 1,000 | 3 h | 5 | 5 |
| Опытный правитель | 30 | 3,000 | 10 h | 10 | 10 |

The invited player separately claims 1 bonus diamond after the first milestone. Active days require five minutes of online play with meaningful recent actions. Repeated captures of the same building do not advance the distinct-house requirement. Offline time and open-but-idle sessions do not qualify.

The inviter can collect an additional 10% of their direct friends' collected cashbox, mining and delivery income. Accrual starts at registration; claims unlock after the friend's first milestone. The friend loses nothing. Transfers, market sales, mission rewards, subsidies and referral payouts are excluded. There are no multi-level commissions. Income uses fixed decimal micro-units and commissions round down to cents cumulatively, so splitting collections cannot manufacture money.

Diamond rewards and commissions require explicit claims. Command receipts, milestone receipts and a unique SQL reward ledger prevent duplicate payouts. Suspended referrals continue to retain auditable progress and accrual, but cannot pay rewards until approved. Rejected referrals cannot pay rewards. Reviews do not confiscate previously spent currency or ban characters.

## Currency accounting

100 cents represent one diamond. The existing `commerce.balanceCents` is the total spendable store balance. `commerce.bonusCents` identifies its non-withdrawable portion. SQL separates these into `diamonds` (funded) and `bonus_diamonds` wallets; do not sum the total balance with the bonus balance a second time. Purchases consume bonus funds first and record funded/bonus portions on each order. Future refunds or withdrawal features must respect this split. Referral diamonds have no transfer or withdrawal command.

## Review commands on the hosting PC

Run from the project directory. The script reads the private `deploy/.env`; it never prints the administrator token.

```powershell
node scripts/referral-admin.mjs report held
node scripts/referral-admin.mjs report all
node scripts/referral-admin.mjs inspect INVITEE_ID
node scripts/referral-admin.mjs audit INVITEE_ID
node scripts/referral-admin.mjs rewards INVITEE_ID
node scripts/referral-admin.mjs connections INVITEE_ID
node scripts/referral-admin.mjs approve INVITEE_ID "Confirmed independent players"
node scripts/referral-admin.mjs hold INVITEE_ID "Needs investigation"
node scripts/referral-admin.mjs reject INVITEE_ID "Confirmed duplicate accounts"
```

Reports are saved to `qa-artifacts/referrals/admin-*.json`, which is excluded from deployment and cannot be fetched through the website. Commands require the private `METRICS_TOKEN`. An empty token disables the administrative API. Review actions require a reason and create a permanent audit record. API reports support `limit` (up to 100), `offset`, `id`, `status`, and kinds `links`, `audit`, `rewards`, `identities`, `connections`.

## Stored evidence

Migration `005-referrals.sql` adds indexed profiles, clicks, immutable relationships, audit events, identity observations and reward receipts. Records include attribution and signup time, rule version, progression, active days, income sources, exact reward amounts, receipt IDs, review decisions, and device/network overlap flags. Exact IPs and subnet prefixes are HMAC-hashed with a stable per-world secret; raw network addresses are not written into these referral records. Browser agents, language and trusted Cloudflare country codes are kept for investigation. The device identifier is a random first-party HttpOnly cookie, not hardware fingerprinting.

A shared device or an account-creation burst can hold rewards for review. A shared IP or subnet is recorded as context; a shared IP is not proof of abuse. Historical device observations remain indexed even after a character's bounded in-memory history changes. The administrator can inspect related accounts and timestamps. Signals assist review and cannot establish that two accounts belong to one person with certainty.

The running server keeps only recent audit events and a bounded click cache. PostgreSQL retains historical records, and eligible clicks can be restored from SQL when attribution needs them. Audit rows and reward receipts are not removed when caches are trimmed. Referral evidence is never included in ordinary player snapshots, public profiles or player-facing referral responses.

Back up the entire database, including world metadata containing the referral HMAC secret. The standard deployment database dump includes it. Never publish that dump, `.env`, administrator tokens or private reports.
