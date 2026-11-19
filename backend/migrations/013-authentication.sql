-- Existing associations remain unverified: no mailbox is silently promoted.
ALTER TABLE email_accounts ADD COLUMN verified_at bigint;
ALTER TABLE sessions ADD COLUMN data jsonb NOT NULL DEFAULT '{}';
CREATE TABLE auth_identities (
 world_id text NOT NULL REFERENCES worlds(id), provider text NOT NULL CHECK(provider IN ('google','email')),
 subject text NOT NULL, character_id text NOT NULL, verified_at bigint NOT NULL,
 label text, PRIMARY KEY(world_id,provider,subject), UNIQUE(world_id,character_id,provider),
 FOREIGN KEY(world_id,character_id) REFERENCES characters(world_id,id)
);
