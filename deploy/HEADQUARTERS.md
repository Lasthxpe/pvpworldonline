# Штаб-квартира и развитие картеля

Implemented in November 2026. Player-facing text is Russian. Headquarters is available through **Картель → Штаб**, and placement starts directly in an eligible owned building's card.

## Implemented behavior

- One headquarters per cartel, established only by its leader in an owned ordinary building. Personal homes, contested buildings, plantations and existing headquarters are ineligible. Protection is enforced by authoritative capture/raid checks. Ordinary building income continues.
- The building is a custodial cartel asset. On leadership transfer, ordinary ownership follows the new leader. Accrued house/mining cash is settled to the former owner; no capture XP or capture-goal credit is granted. Headquarters levels/upgrades remain intact. Missing leaders are repaired through the existing succession migration. Disband removes headquarters protection and preserves ordinary ownership.
- Placement is free. Relocation costs **$25,000 from the treasury**, available **7 days** after placement or relocation. The former building loses headquarters protection in the same transaction. Upgrades move with the headquarters.
- Public map icon, gold building outline, level badge and public inspection card. Public inspection includes cartel emblem/name, level, location, member and plantation counts, ranking, and protected status. Treasury/development management remains member-only and server-authorized.
- Voluntary, cent-precise contributions; one shared project with a treasury reservation; project funding, completion and cancellation; audited development and operational expenses. Reservations remain inside total treasury balance and are excluded from spendable funds. Excess project donations go to the free treasury. Cancelling a project releases its reservation without returning personal contributions.
- Unrestricted `clanTreasuryPay` withdrawals are disabled. Historical payouts remain visible as archive records.
- Headquarters/treasury screens show five tabs: Обзор, Участники, Плантации, Штаб, Казна. The existing global leaderboard remains the cartel rankings entry point.

## Live economy and configured prices

The actual plantation rates are **$3,000 / $6,000 / $10,000 per 10 minutes**, ten times the illustrative specification. A medium plantation normally contributes at least **$9,000/hour** to treasury. The existing 50% member / 25% treasury / 25% operator allocation is preserved, including its existing rules that route ineligible shares, rounding and expired operator shares back into treasury.

All development prices below are in ordinary game dollars and are charged to treasury. Rules store integer cents in [headquarters-rules.js](../headquarters-rules.js).

| HQ level purchased | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Cost | $15,000 | $30,000 | $55,000 | $90,000 | $140,000 | $210,000 | $300,000 | $420,000 | $600,000 |

| Branch | Tier costs | Required HQ levels | Total effect by tier |
| --- | --- | --- | --- |
| Production | $12,000 / $30,000 / $65,000 / $120,000 / $200,000 | 1 / 3 / 5 / 7 / 9 | +4% / +8% / +12% / +16% / +20% plantation production |
| Intelligence | $8,000 / $30,000 / $80,000 | 1 / 4 / 7 | Detailed attack alerts / recent hostile activity / public attacker roster inside attacked owned plantation zones |
| Logistics | $20,000 / $60,000 / $140,000 | 2 / 5 / 8 | 15% / 30% / 50% maximum defensive travel subsidy |
| Member support | $15,000 / $40,000 / $90,000 | 2 / 4 / 6 | 1 / 2 / 3 energy rations per member per UTC day |

Production is applied once when production units accrue, before allocation. Changes settle old-rate accrual before enabling the new bonus. Houses, contested rewards and combat attributes are unaffected. HQ level 10 also provides the top visible prestige level; it does not add a combat multiplier.

Project prices are locked when selected. Direct upgrade requests quote both the next tier and expected cost to prevent stale purchases.

## Operational safeguards

- Leadership or officers explicitly authorized for treasury spending configure separate daily energy/travel budgets. Both start at **$0** and are limits, not an additional wallet or grant. Maximum configurable budget is $1,000,000 per category/day. Actual spending must fit both the budget and unreserved treasury funds.
- One ration costs the normal **$1,000** food price for **100 base energy**, with existing food bonuses and the existing energy cap. Support requires 10 minutes of membership, is unavailable in combat/full energy, and the account's daily allowance survives rejoining, switching cartels, reconnecting and restart.
- Defensive travel is an explicit opt-in for an actively attacked plantation owned by the member's cartel. A normal paid $10,000 trip costs the player $8,500 / $7,000 / $5,000, with treasury paying the remaining $1,500 / $3,000 / $5,000. Ordinary free trips remain free and do not consume treasury or paid-subsidy allowance. Normal approach-road landing rules are retained.
- At most two paid subsidies per character per UTC day, one per attack incident, with a 10-minute membership grace period. Subsiding accounts must still spend personal money; no money is minted or paid back to them.
- Intelligence exposes public identity/level/equipment score and recent attacks on owned plantations. It does not expose private account information or track players outside those zones.

## Persistence and audit

No database schema migration or new table is required. Existing PostgreSQL records store:

- `world_records` clan JSON: `headquarters`, `headquartersPlacementSequence`, `project`, `operational`.
- Building ownership JSON: `headquartersId`.
- Character JSON: `cartelSupportUsage`, `cartelTravelUsage`.
- Existing `cartel_finance`, character accounting, currency ledger and command receipts persist all financial changes atomically.

Audit includes amounts, deltas, timestamp, actor name/ID/role, grant authority, source/destination, balance and relevant project/upgrade/plantation/building. Tier purchases, placements, support claims and defensive travel also use deterministic finance IDs to reject restoration-based replays. Financial reservations, claims, relocation and custody changes use the existing rollback journal and committed command receipts.

## Validation and operations

Automated coverage includes eligibility, authoritative protection, income, succession, relocation, disband, permissions, all ten levels/branches, project accounting, stale quotes, daily resets, travel cost splits, free trips, concurrent spending, database rollback, restoration and receipt replay. WebKit checks exercise desktop and mobile placement, shared projects, live form balances, support, treasury, public inspection, map presentation, leadership transfer and subsidized defense travel. Detailed results/screenshots are in `qa-artifacts/headquarters-20261116`.

Source backup: `backups/headquarters-20261116`. Pre-release database backup: `deploy/backups/before-headquarters-20261116`. Previous image: `street-empire:before-headquarters-20261116`.

Rollback must restore the matching image **and database**: older code does not enforce headquarters protection or project reservations. Existing balances are not changed merely by installing the feature; no cartel is automatically charged or assigned a headquarters.

The requested core features are implemented. Long-term price/production tuning should be monitored against real cartel participation and treasury accumulation. Voluntary contributions are not personally refundable, and disbanded-cartel treasury remains archived rather than being distributed to leaders.
