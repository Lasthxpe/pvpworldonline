# MapWars sandbox deployment

The game runs one authoritative simulation per world. PostgreSQL stores characters, wallets, individual gear, building ownership, accounts, hashed sessions, market/trade records, battles, command receipts, currency movements and versioned gameplay events. The outbox updates daily analytics after the originating transaction commits. Additional feature state is retained in JSONB alongside indexed core fields.

Desktop and mobile use the same server and account. Mobile preview is `/assets/mobile-preview.html`. Desktop is `/`. Register the existing character through the account menu before switching devices. A guest character belongs to its browser session until registered.

## Deploy

Use a Linux VPS with Docker Compose, persistent disk and sufficient memory for the full Israel road graph. Start with at least 8 GB RAM and measure the actual workload before admitting public players.

1. Copy the project to the server, including map assets. Keep private save files and backups outside the public proxy.
2. In `deploy`, copy `.env.example` to `.env`. Replace the password with a random hexadecimal string. Set `DOMAIN` and `WORLD_ID`.
3. Point the domain's DNS A record at the VPS. Add an AAAA record only if IPv6 is configured. Open TCP 80/443 and UDP 443. The database and game ports remain internal.
4. Run `docker compose up -d --build` from `deploy`. Caddy obtains and renews HTTPS certificates and forwards WebSocket connections.
5. Check `https://mapwars.life/api/ready` and `docker compose logs game`. The readiness endpoint should return `{"ok":true}`.

Change `DOMAIN` and restart the deployment when the name changes. The application reads `PUBLIC_ORIGIN` from configuration.

## Import the current local game

Take a copy of `data/world.json` after stopping the local game gracefully. Keep that original backup.

Before starting the destination game for the first time, start the database with `docker compose up -d db`. Copy the save into the project as `import/world.json`, then run from `deploy` on Linux:

```sh
docker compose run --rm -v "$(pwd)/../import:/import:ro" game node scripts/import-world.js /import/world.json
docker compose up -d
```

The importer refuses an existing destination world. If a blank sandbox has already been created, choose a new `WORLD_ID` for the import. Legacy browser sessions are migrated to hashed credentials. Logging into a new domain requires the registered account because browser cookies belong to the original host.

## Backups and recovery

Run `sh backup.sh` daily and copy the resulting dump to separate storage. Retain multiple daily copies. Also back up immutable map assets and deployment configuration. Keep the `.env` credentials securely.

To restore, stop the game, restore into a new empty database and point `DATABASE_URL` at it. Validate the restored world before reopening access. For a new empty database named `mapwars_restore`:

```sh
docker compose stop game
docker compose exec db createdb -U mapwars mapwars_restore
docker compose exec -T db pg_restore -U mapwars -d mapwars_restore --no-owner < backups/CHOSEN.dump
```

Set the game connection database to `mapwars_restore` in Compose, then start the game. Session credentials, receipts and event history are part of the database backup.

## Consistency and network behavior

Commands execute in a bounded queue and persist before success is acknowledged. Repeating the same request ID applies the command once. Reusing an ID with different contents is rejected. Failed transactions roll back live mutations. A database connection failure stops simulation writes. Restart from the committed state and reconcile commands through their receipts.

WebSocket clients receive an initial baseline followed by entity/field changes. Reconnects receive a fresh baseline. Detailed ownership is limited to the player's vicinity and camera view. Slow connections are disconnected and can reconnect. Movement interpolation remains in the shared mobile/desktop renderer.

Static assets use ETags and compression. Versioned map tiles have long-lived cache headers and can be cached by a CDN. Gameplay responses and account routes must bypass CDN caching.

The server currently uses one process and one database writer for a world, enforced by a PostgreSQL advisory lock. Multiple independent worlds can run under different IDs. Thousands of players in one world require further regional simulation partitioning and load validation. Cross-region ownership transfer and distributed combat coordination are future work.

## Validation

`pnpm test` runs the gameplay suite. `pnpm test:foundation` starts a temporary PostgreSQL cluster for persistence and rollback checks. `pnpm test:load` creates a separate database world, starts the actual game server and simulates 300 WebSocket players moving for 30 seconds. It writes `foundation-load-results.json`. Change `LOAD_PLAYERS` and `LOAD_SECONDS` to adjust the run.

The load test measures server transport and simulation. Browser rendering performance, mobile radio behavior and public-host latency need separate device testing. The local character save is never imported or modified by these tests.

Review player names and credentials before a public launch, provide account recovery, and connect an actual payment provider with server-verified receipts before enabling real purchases. The existing payment UI does not settle real payments.

## Measured local validation

On 2026-11-14, 180 automated tests passed. A read-only copy of the existing save containing 9 characters, 70,426 building records and 412 gear items was imported into a temporary PostgreSQL database and recovered successfully. Currency comparisons allow PostgreSQL's eight-decimal storage precision.

The final local stress run kept 300 WebSocket clients connected and acknowledged all 4,500 movement commands over 30 seconds with zero command errors or pending acknowledgements. Command latency was 1,158 ms at the median and 1,617 ms at the 95th percentile. This synchronized burst workload still exceeds a responsive gameplay latency target. Treat this as a tested foundation and a capacity baseline. Further profiling and sustained testing on the actual host are required before claiming public launch capacity or thousands of concurrent players. The stress world was newly seeded and does not represent 300 mature accounts with large holdings.

The nearby animation budget is 48 other players per client. The complete player roster remains available for rankings and profiles. Distant players receive coarse positions and no live routes. This budget is shared by desktop and mobile.

Set METRICS_TOKEN to a separate random secret, then read /api/metrics with an Authorization header containing Bearer followed by that token. Monitor queue depth, simulation time, broadcast time, database commit time, memory, event-loop delay and errors. Keep this token outside the game client.

Docker and a remote hosting account were unavailable in the development environment. Container startup, HTTPS certificate issuance, DNS and public-network behavior remain unverified.
