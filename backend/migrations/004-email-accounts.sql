CREATE TABLE email_accounts (
 world_id text NOT NULL REFERENCES worlds(id), email text NOT NULL,
 character_id text NOT NULL, linked_at bigint NOT NULL,
 PRIMARY KEY(world_id,email), UNIQUE(world_id,character_id),
 FOREIGN KEY(world_id,character_id) REFERENCES characters(world_id,id)
);
