LATENCY, COMBAT AND PLANTATIONS — 16 NOVEMBER 2026
Plantation production increased tenfold: $3,000 / $6,000 / $10,000 per ten minutes. Existing shares, ownership caps, timers and operator limits remain in place. Map markers use absolute positioning and a bottom-left geographic anchor, tested across zoom levels and mobile/desktop layouts.
The production world exceeded 80,000 owned buildings. Simulation and subscription paths now use derived owner/stat/spatial indices, refreshed by transactions and rollback. PostgreSQL receives only explicitly changed ownership rows. Income accrues in memory against per-building timestamps; stored baselines recover elapsed house and farm earnings after restart. Collection and changes to income bonuses/caps checkpoint affected balances. No rewards or passive income are intentionally reduced.
Migration 011 archives the complete existing cash ledger before limiting hot character history to 256 entries. Full history and 24-hour totals are available through the authenticated accounting-history endpoint and Accounting's history control. Archive inserts, wallet changes and request receipts commit together. Rollback to the pre-change release must restore its matching database backup too, since old code does not interpret timestamped income baselines.
Combat presentation uses a monotonic clock that ignores duplicate/stale packets, with smooth warning-meter animation. Guard responds locally while waiting for its compact durable acknowledgement. The server records input arrival time itself and prevents a queued simulation tick from resolving attacks past a pending Guard; client timestamps cannot backdate an input. This compensates server queue delay, not network transit time.
Validation and production-sized benchmark artifacts: qa-artifacts/performance-20261116. Source backup: backups/performance-20261116; pre-release database and image backup: deploy/backups/before-performance-20261116 and street-empire:before-performance-20261116.

INTERFACE AND PROGRESSION — 16 NOVEMBER 2026
Empire is now a compact cities/ownership/protection dashboard. Online uses leaderboard-style rows, search, friends and incoming-request tabs. Friend requests are bilateral and durable: pending, accept/reject, notifications; AI profiles cannot receive requests. Existing friendships are preserved.
Route lines use the same MotionBuffer playback and remaining road segments as the character, including streamed previews, acknowledgements and immediate stops. Mobile HUD, campaign and tool positions reserve measured UI space; full-menu duplication in the side toolbar is removed. Building surfaces are 85% opaque; roof outlines use a small depth bias and multisample antialiasing.
Protection costs 25% of actual hourly protected-house income (half the previous price); auto-protection follows the same rate. Existing paid coverage stays valid.
Specializations grant 20 points by level 50: two at 10, then one at each of 13, 15, 17, 19, 22, 24, 26, 28, 30, 33, 35, 37, 39, 42, 44, 46, 48 and 50. Investments remain intact; every reset costs five diamonds, spends bonus funds first, refunds all invested skill points and is blocked during combat.
Referral diamond rewards now have two stages: level 20 pays 3, level 50 pays another 5. Previous paid milestone rewards count toward this eight-diamond budget and are never removed; obsolete unclaimed stages cannot be claimed. Referral commission, attribution evidence, review controls and the separate invitee welcome reward remain in place.
Validation: interface-progression.test.js plus the full regression suite; browser evidence is in qa-artifacts/interface-progression. Source backup: backups/interface-progression-20261116.

CARTELS AND PLANTATIONS — 16 NOVEMBER 2026
This release uses the existing clan identifiers and organization data; the player-facing name is Картели.

Configuration: cartel-rules.js (rules, four real-coordinate seed locations, production tiers). Initial defaults: level 8; 20 members; 3 owned plantations; fixed 60-second capture; 15-minute stabilization; 10-minute production cycles; small $300, medium $600, large $1,000 per cycle. Creation is free, with a five-minute recreation cooldown to limit empty-organization spam.

Gameplay: membership/roles, invitations and applications, map radii/markers, immediate grouped attack alerts with location actions, ordinary road movement and quick travel, existing live combat/Guard, automatic income and treasury payouts. Generic human PvP still requires consent; only a nearby rival challenging an active plantation takeover can start the same battle system without consent. Combat pauses the capture; losing/drawing, leaving, disconnecting or restarting cancels it. A successful attack resumes after combat. Attempts have a configurable four-minute ceiling to prevent endless occupation by repeated paused fights. Quick travel retains the existing hourly free trip and $10,000 paid trip and lands outside the capture area.

Economy: actual controlled milliseconds are prorated into integer cents; 50% members, 25% treasury, 25% operator. Members need ten minutes of membership and ten genuine distinct qualifying building captures or a successful plantation capture/defense, with activity in the last 24 hours. They need not be online when paid. Ineligible/unallocated shares and cent rounding go to the treasury. Operators receive the first six payout cycles; per-plantation daily limits of six operator payments apply to both the player and cartel and do not reset on recapture. After expiry the allocation moves to treasury. Plantations do not receive building, vehicle, gear, premium or referral-income multipliers. There is no up-front capture reward. The treasury can distribute its own earned game currency to members; only leaders and explicitly authorized officers can do this. Personal deposits and unapproved production/security/logistics upgrades are not activated.

Persistence: clans and plantations use existing world_records and the authoritative single-writer transaction. Migration 010-cartel-finance.sql adds an append-only cartel_finance ledger. All wallet credits, treasury changes, production cursors, payout receipts and request receipts commit together. The live state keeps only the latest 256 financial events while PostgreSQL retains the complete history. The history endpoint is membership-authorized. Restoring an inconsistent old cursor against newer wallets is rejected rather than credited again. JSON-only development retains a bounded history, while production uses PostgreSQL.

Validation: node --test cartels.test.js backend/cartels-postgres.test.js. Set CARTELS_TEST_DATABASE_URL to an isolated PostgreSQL instance to enable durable financial tests. qa-artifacts/cartels contains mobile/desktop screenshots and browser checks. Four plantations produce at most $13,200/hour worldwide; the initial per-cartel cap limits one organization to $11,400/hour at the proposed tiers. After operator expiry, half goes to eligible members and half to treasury. These are playtest values, not a finalized economy. Coordinated account farms and groups swapping territory should be monitored; controlled-time accounting, finite allocations, membership/activity checks, stabilization and quotas prevent creation of extra payout money, but are not a complete identity/anti-collusion system.

Historical prototype notes below describe earlier builds and are not the current deployment contract. Current hosting is documented in deploy/README.md.

PvP World Online — multiplayer game

UI REBUILD — 12 NOVEMBER 2026
Russian Nova-style interface: compact HUD, original navigation SVGs, grouped bottom dock, centered sheets, garage, crew, weapons, storage, collections, market, business, wardrobe, profile and profile subpages. Working day/night/auto themes, browser UI preferences and validated player name/colour/emoji changes. Narrow screens use a horizontally scrollable bottom dock. 25 tests pass. See UI-MATCH-COVERAGE.txt for implemented and missing functionality.

ORIGINAL ASSET IMPORT — 12 NOVEMBER 2026
48 GLB files, 92 images and 22 fonts imported. Player, vehicle, wardrobe, inventory and catalogue visuals now use the actual available assets. Item appraisals and names use the saved client catalogue. Nine skins are listed. Existing player state is preserved.

EARLIER CONTENT UPDATE — 12 NOVEMBER 2026
67 item definitions across eight categories; illustrated rarity cards, search/filter, details, and stack counts. Original vehicle and character miniatures, rotatable 3D previews, seven purchasable skins, wearable watch/chain/ring, red/blue/black energy drinks, ordinary/blessed upgrade scrolls, individual weapon upgrades, armour glow, per-vehicle tuning, and once-only goals.
Existing saves migrate to schema 2. A pre-update backup is in backups/content-update/. No player reset is performed.
Storage now adds each vehicle boot plus one slot per ten points. Home items and worn jewellery earn 0.1% of appraisal/hour into their own 48-hour reserve; taking items off preserves earned money.
25 automated checks pass, including isolated two-client multiplayer tests.


RUN
Double-click Play.cmd, or run npm start in this folder. Requires Node.js (already installed on this computer).
Open http://localhost:8770 on the host. Other devices on the same trusted LAN open the LAN address printed by the server (currently http://192.168.1.152:8770).
Keep the host running. If a second device cannot connect, Windows Firewall must allow Node on the private network. Do not expose this development server through router port forwarding.
No internet is required to play: map tiles, road geometry, buildings and rendering libraries are local.

PLAY
Click empty map to move; click a building to inspect and use Move here. Stop halts movement. Follow tracks your piece.
Start with $0, on foot, empty inventory and no crew. Capture two neutral points for 10 starter Primus parts. Craft it in Garage, equip it, and hire your first free crew member.
Capture starts automatically while stationary. Each active crew member adds a separate capture job and a metre of radius. Existing jobs survive movement while their targets remain within range. Queues refill while stationary.
Each point earns $1/hour before explicit repair/security modifiers. Collect through Income. System deliveries provide early active income.
Players have separate browser-cookie identities. Another browser profile or device joins as a new player. Losing the cookie does not delete the old profile, but this prototype has no account recovery UI.

IMPLEMENTED
Shared authoritative world; real road routing; direct aircraft travel; original GLB tabletop pieces; owner-colored 3D buildings; zoom-dependent outlines; independent capture bars; neutral-only captures; live multiplayer updates; atomic file persistence and offline income.
Eleven-vehicle catalogue; starter crafting; vehicle purchases; crew capacity/energy; ten-part weapon crafting and equipment; storage expansion; NPC weapon/vehicle parts market; collectibles and five permanent collection bonuses; six home display slots; two-star repairs and security; proximity-gated bank; repeatable deliveries; taxi business; tuning.
No external accounts, real-money payments, messages, or real-player marketplace trades are made.

SAVE AND BACKUP
Authoritative save: data/world.json. Stop the server before manually restoring a backup. Saves are replaced atomically every five seconds and after commands. A failed JSON load stops the server rather than overwriting your save.
The old RMR-Prototype folder and its browser saves were not changed.
The server exposes only browser assets; saves, source-server code and logs are not served.

VALIDATION
npm test runs pure simulation checks plus a separate two-client HTTP/SSE integration test on port 8781 using a temporary save. It does not modify the playable world.
Verified: 1 + crew concurrency, queue refill, in-range movement continuity, out-of-range cancellation, contested claims, exact base income, repairs, security, collection idempotence, bank conservation/proximity, crafting/display conservation, level-6 crew unlock, real road routes, private session tokens, separate clients, shared claims, reconnect identity, save persistence, and blocked private-file access.

SCOPE
This is one Tel Aviv area (7,606 footprints), not a world map or production multiplayer service. Only the host needs Node; clients need a browser. LAN transport is HTTP and guest cookies are intended for a trusted network.
Combat/PVP, human trades, auctions, cryptocurrency, fuel stations/factories, Mars, salaries, taxes, subscriptions and payment processing are not enabled. The UI describes those limitations rather than showing fake working systems.
Weapon, armour, skin and crew power are calculated in the profile; player combat remains disabled. Final Boss passive money and Cap tax bonuses are not implemented. Security changes income only; no police simulation. The taxi business, part prices, storage upgrades, milestone rewards and loot probabilities are prototype-designed economy rules.
No production scalability or internet security claim is made. The simulation scans this small area and broadcasts full ownership state; a larger world needs spatial indexing, database transactions, account authentication and delta updates.

MAP / LIBRARIES
Map geometry and tiles: OpenStreetMap contributors, https://www.openstreetmap.org/copyright (ODbL data). MapLibre and Three.js are locally bundled from the existing prototype. Original character/vehicle GLBs, item pictures and fonts are now imported locally; see ORIGINAL-ASSET-COVERAGE.txt and rmr-assets-manifest.json.
Before external distribution, package the applicable third-party library/style licenses and retain data attribution.
