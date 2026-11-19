ALTER TABLE chat_messages ADD COLUMN cartel_id text;
ALTER TABLE chat_messages DROP CONSTRAINT chat_messages_channel_check;
ALTER TABLE chat_messages ADD CONSTRAINT chat_messages_channel_check CHECK(channel IN ('global','market','direct','cartel'));
ALTER TABLE chat_messages ADD CONSTRAINT chat_cartel_scope CHECK((channel='cartel')=(cartel_id IS NOT NULL));
CREATE INDEX chat_cartel_history ON chat_messages(world_id,cartel_id,created_at DESC,id DESC) WHERE channel='cartel';
