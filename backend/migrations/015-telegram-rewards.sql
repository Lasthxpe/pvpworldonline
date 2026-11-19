CREATE TABLE telegram_reward_accounts (
 world_id text NOT NULL REFERENCES worlds(id), game_account_id text NOT NULL,
 telegram_user_id bigint NOT NULL CHECK(telegram_user_id>0),
 membership_verified boolean NOT NULL DEFAULT false,
 reward_claimed boolean NOT NULL DEFAULT false,
 linked_at timestamptz NOT NULL, verified_at timestamptz, claimed_at timestamptz,
 profile jsonb NOT NULL DEFAULT '{}', data jsonb NOT NULL,
 PRIMARY KEY(world_id,game_account_id), UNIQUE(world_id,telegram_user_id),
 FOREIGN KEY(world_id,game_account_id) REFERENCES characters(world_id,id)
);
CREATE TABLE telegram_reward_challenges (
 world_id text NOT NULL REFERENCES worlds(id), token_hash text NOT NULL,
 game_account_id text NOT NULL, expires_at timestamptz NOT NULL, data jsonb NOT NULL,
 PRIMARY KEY(world_id,token_hash), FOREIGN KEY(world_id,game_account_id) REFERENCES characters(world_id,id)
);
CREATE INDEX telegram_challenge_owner_idx ON telegram_reward_challenges(world_id,game_account_id);
CREATE TABLE telegram_reward_claims (
 world_id text NOT NULL REFERENCES worlds(id), receipt_id uuid NOT NULL,
 reward_key text NOT NULL, game_account_id text NOT NULL, telegram_user_id bigint NOT NULL,
 membership_verified boolean NOT NULL CHECK(membership_verified),
 reward_claimed boolean NOT NULL CHECK(reward_claimed), claimed_at timestamptz NOT NULL,
 data jsonb NOT NULL, PRIMARY KEY(world_id,receipt_id),
 UNIQUE(world_id,reward_key,game_account_id), UNIQUE(world_id,reward_key,telegram_user_id),
 FOREIGN KEY(world_id,game_account_id) REFERENCES characters(world_id,id)
);
CREATE TABLE telegram_bot_updates (
 world_id text NOT NULL REFERENCES worlds(id), update_id bigint NOT NULL,
 handled_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(world_id,update_id)
);
