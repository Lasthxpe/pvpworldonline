CREATE TABLE IF NOT EXISTS chat_messages (
 world_id text NOT NULL REFERENCES worlds(id), id uuid NOT NULL,
 sender_id text NOT NULL, recipient_id text, channel text NOT NULL CHECK(channel IN ('global','market','direct')),
 body text NOT NULL CHECK(char_length(body) BETWEEN 1 AND 500), request_id text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(world_id,id), UNIQUE(world_id,sender_id,request_id),
 FOREIGN KEY(world_id,sender_id) REFERENCES characters(world_id,id),
 FOREIGN KEY(world_id,recipient_id) REFERENCES characters(world_id,id),
 CHECK((channel='direct')=(recipient_id IS NOT NULL)), CHECK(sender_id IS DISTINCT FROM recipient_id)
);
CREATE INDEX IF NOT EXISTS chat_channel_history ON chat_messages(world_id,channel,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS chat_sender_history ON chat_messages(world_id,sender_id,created_at DESC);
CREATE INDEX IF NOT EXISTS chat_recipient_history ON chat_messages(world_id,recipient_id,created_at DESC) WHERE recipient_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS chat_reads (
 world_id text NOT NULL, player_id text NOT NULL, thread text NOT NULL,
 last_seen timestamptz NOT NULL,
 PRIMARY KEY(world_id,player_id,thread),
 FOREIGN KEY(world_id,player_id) REFERENCES characters(world_id,id)
);

CREATE INDEX IF NOT EXISTS chat_direct_pair_history ON chat_messages(world_id,LEAST(sender_id,recipient_id),GREATEST(sender_id,recipient_id),created_at DESC,id DESC) WHERE channel='direct';
