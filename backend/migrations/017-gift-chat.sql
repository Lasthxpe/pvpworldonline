ALTER TABLE chat_messages ADD COLUMN gift_snapshot jsonb;
ALTER TABLE chat_messages ADD CONSTRAINT chat_gift_direct CHECK(gift_snapshot IS NULL OR channel='direct');
