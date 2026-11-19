CREATE TABLE player_ledger (
 world_id text NOT NULL REFERENCES worlds(id),
 character_id text NOT NULL,
 id text NOT NULL,
 at bigint NOT NULL,
 data jsonb NOT NULL,
 PRIMARY KEY(world_id,character_id,id)
);
CREATE INDEX player_ledger_history_idx ON player_ledger(world_id,character_id,at DESC,id DESC);
