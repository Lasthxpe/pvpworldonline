-- Immutable financial audit, committed atomically with cartel and player wallets.
CREATE TABLE cartel_finance (
 world_id text NOT NULL REFERENCES worlds(id),
 id text NOT NULL,
 clan_id text NOT NULL,
 event_type text NOT NULL,
 at bigint NOT NULL,
 data jsonb NOT NULL,
 PRIMARY KEY(world_id,id)
);
CREATE INDEX cartel_finance_history_idx ON cartel_finance(world_id,clan_id,at DESC,id DESC);
CREATE INDEX cartel_finance_recent_idx ON cartel_finance(world_id,at DESC,id DESC);
