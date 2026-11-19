CREATE TABLE IF NOT EXISTS worlds (
 id text PRIMARY KEY, revision bigint NOT NULL DEFAULT 0,
 metadata jsonb NOT NULL DEFAULT '{}', updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS characters (
 world_id text NOT NULL REFERENCES worlds(id), id text NOT NULL,
 name text NOT NULL, level integer NOT NULL CHECK(level>=1), xp numeric(24,6) NOT NULL CHECK(xp>=0),
 captured integer NOT NULL CHECK(captured>=0), crew integer NOT NULL CHECK(crew>=0),
 position jsonb NOT NULL, state jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(world_id,id)
);
CREATE TABLE IF NOT EXISTS wallets (
 world_id text NOT NULL, character_id text NOT NULL, currency text NOT NULL,
 balance numeric(30,8) NOT NULL CHECK(balance>=0),
 PRIMARY KEY(world_id,character_id,currency),
 FOREIGN KEY(world_id,character_id) REFERENCES characters(world_id,id)
);
CREATE TABLE IF NOT EXISTS gear_instances (
 world_id text NOT NULL REFERENCES worlds(id), id text NOT NULL,
 owner_id text NOT NULL, category text NOT NULL, rarity text NOT NULL,
 upgrade integer NOT NULL CHECK(upgrade>=0), location text NOT NULL CHECK(location IN ('inventory','market','trade')),
 data jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(world_id,id),
 FOREIGN KEY(world_id,owner_id) REFERENCES characters(world_id,id)
);
CREATE INDEX IF NOT EXISTS gear_owner_idx ON gear_instances(world_id,owner_id,location);
CREATE TABLE IF NOT EXISTS building_ownership (
 world_id text NOT NULL REFERENCES worlds(id), building_id text NOT NULL,
 owner_id text NOT NULL, revision bigint NOT NULL DEFAULT 1,
 cash numeric(30,8) NOT NULL CHECK(cash>=0), data jsonb NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(world_id,building_id),
 FOREIGN KEY(world_id,owner_id) REFERENCES characters(world_id,id)
);
CREATE INDEX IF NOT EXISTS ownership_owner_idx ON building_ownership(world_id,owner_id);
CREATE TABLE IF NOT EXISTS accounts (
 world_id text NOT NULL, username text NOT NULL, character_id text NOT NULL,
 password_hash text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(world_id,username), UNIQUE(world_id,character_id),
 FOREIGN KEY(world_id,character_id) REFERENCES characters(world_id,id)
);
CREATE TABLE IF NOT EXISTS sessions (
 world_id text NOT NULL, token_hash text NOT NULL, character_id text NOT NULL,
 expires_at timestamptz NOT NULL, revoked_at timestamptz,
 PRIMARY KEY(world_id,token_hash), FOREIGN KEY(world_id,character_id) REFERENCES characters(world_id,id)
);
CREATE INDEX IF NOT EXISTS session_expiry_idx ON sessions(expires_at);
CREATE TABLE IF NOT EXISTS game_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 world_id text NOT NULL REFERENCES worlds(id), revision bigint NOT NULL,
 event_type text NOT NULL, character_id text, entity_id text,
 schema_version integer NOT NULL DEFAULT 1, rules_version text NOT NULL,
 payload jsonb NOT NULL, occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS events_player_time_idx ON game_events(world_id,character_id,occurred_at DESC);
CREATE TABLE IF NOT EXISTS currency_ledger (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 world_id text NOT NULL, character_id text NOT NULL, currency text NOT NULL,
 delta numeric(30,8) NOT NULL, balance numeric(30,8) NOT NULL CHECK(balance>=0),
 reason text NOT NULL, request_id text, revision bigint NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(world_id,character_id,currency) REFERENCES wallets(world_id,character_id,currency)
);
CREATE INDEX IF NOT EXISTS ledger_player_idx ON currency_ledger(world_id,character_id,id DESC);
CREATE TABLE IF NOT EXISTS command_receipts (
 world_id text NOT NULL, character_id text NOT NULL, request_id text NOT NULL,
 signature text NOT NULL, result jsonb NOT NULL, revision bigint NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(world_id,character_id,request_id),
 FOREIGN KEY(world_id,character_id) REFERENCES characters(world_id,id)
);
CREATE TABLE IF NOT EXISTS outbox (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, event_id bigint NOT NULL UNIQUE REFERENCES game_events(id),
 attempts integer NOT NULL DEFAULT 0, available_at timestamptz NOT NULL DEFAULT now(),
 processed_at timestamptz, last_error text
);
CREATE INDEX IF NOT EXISTS outbox_pending_idx ON outbox(available_at,id) WHERE processed_at IS NULL;
CREATE TABLE IF NOT EXISTS analytics_counts (
 world_id text NOT NULL, day date NOT NULL, event_type text NOT NULL, count bigint NOT NULL,
 PRIMARY KEY(world_id,day,event_type)
);
CREATE TABLE IF NOT EXISTS world_records (
 world_id text NOT NULL REFERENCES worlds(id), kind text NOT NULL, id text NOT NULL,
 data jsonb NOT NULL, PRIMARY KEY(world_id,kind,id)
);
