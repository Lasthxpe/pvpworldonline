ALTER TABLE chat_messages ADD COLUMN transfer_snapshot jsonb;
ALTER TABLE chat_messages ADD CONSTRAINT chat_transfer_direct CHECK(transfer_snapshot IS NULL OR channel='direct');
