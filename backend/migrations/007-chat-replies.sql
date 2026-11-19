ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS reply_to_id uuid;
ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS reply_snapshot jsonb;
ALTER TABLE chat_messages ADD CONSTRAINT chat_reply_message FOREIGN KEY(world_id,reply_to_id) REFERENCES chat_messages(world_id,id);
ALTER TABLE chat_messages ADD CONSTRAINT chat_reply_pair CHECK ((reply_to_id IS NULL)=(reply_snapshot IS NULL));
