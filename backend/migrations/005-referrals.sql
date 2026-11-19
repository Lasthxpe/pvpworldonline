CREATE TABLE referral_profiles (
 world_id text NOT NULL REFERENCES worlds(id), character_id text NOT NULL, code text NOT NULL,
 created_at bigint NOT NULL, data jsonb NOT NULL,
 PRIMARY KEY(world_id,character_id), UNIQUE(world_id,code),
 FOREIGN KEY(world_id,character_id) REFERENCES characters(world_id,id)
);
CREATE TABLE referral_clicks (
 world_id text NOT NULL REFERENCES worlds(id), id text NOT NULL, referrer_id text NOT NULL,
 created_at bigint NOT NULL, expires_at bigint NOT NULL, data jsonb NOT NULL,
 PRIMARY KEY(world_id,id), FOREIGN KEY(world_id,referrer_id) REFERENCES characters(world_id,id)
);
CREATE INDEX referral_clicks_owner_idx ON referral_clicks(world_id,referrer_id,created_at DESC);
CREATE INDEX referral_clicks_expiry_idx ON referral_clicks(world_id,expires_at);
CREATE TABLE referral_links (
 world_id text NOT NULL REFERENCES worlds(id), invitee_id text NOT NULL, referrer_id text NOT NULL,
 status text NOT NULL CHECK(status IN ('active','held','rejected')), created_at bigint NOT NULL, data jsonb NOT NULL,
 PRIMARY KEY(world_id,invitee_id), CHECK(invitee_id<>referrer_id),
 FOREIGN KEY(world_id,invitee_id) REFERENCES characters(world_id,id),
 FOREIGN KEY(world_id,referrer_id) REFERENCES characters(world_id,id)
);
CREATE INDEX referral_links_owner_idx ON referral_links(world_id,referrer_id,created_at DESC);
CREATE INDEX referral_links_review_idx ON referral_links(world_id,status,created_at DESC);
CREATE TABLE referral_audit (
 world_id text NOT NULL REFERENCES worlds(id), id uuid NOT NULL, event_type text NOT NULL,
 referrer_id text, invitee_id text, character_id text, occurred_at bigint NOT NULL, data jsonb NOT NULL,
 PRIMARY KEY(world_id,id)
);
CREATE INDEX referral_audit_kind_idx ON referral_audit(world_id,event_type,occurred_at DESC);
CREATE INDEX referral_audit_referrer_idx ON referral_audit(world_id,referrer_id,occurred_at DESC);
CREATE INDEX referral_audit_invitee_idx ON referral_audit(world_id,invitee_id,occurred_at DESC);
CREATE TABLE referral_identity_observations (
 world_id text NOT NULL REFERENCES worlds(id), event_id uuid NOT NULL, character_id text NOT NULL,
 device_hash text NOT NULL, ip_hash text NOT NULL, network_hash text NOT NULL,
 country text, user_agent text NOT NULL, language text NOT NULL, observed_at bigint NOT NULL,
 PRIMARY KEY(world_id,event_id),
 FOREIGN KEY(world_id,event_id) REFERENCES referral_audit(world_id,id),
 FOREIGN KEY(world_id,character_id) REFERENCES characters(world_id,id)
);
CREATE INDEX referral_identity_device_idx ON referral_identity_observations(world_id,device_hash,observed_at DESC);
CREATE INDEX referral_identity_ip_idx ON referral_identity_observations(world_id,ip_hash,observed_at DESC);
CREATE INDEX referral_identity_network_idx ON referral_identity_observations(world_id,network_hash,observed_at DESC);
CREATE INDEX referral_identity_player_idx ON referral_identity_observations(world_id,character_id,observed_at DESC);
CREATE TABLE referral_reward_ledger (
 world_id text NOT NULL REFERENCES worlds(id), event_id uuid NOT NULL, recipient_id text NOT NULL,
 invitee_id text NOT NULL, reward_key text NOT NULL, currency text NOT NULL CHECK(currency IN ('cash','bonus_diamonds')),
 amount_cents numeric(30,0) NOT NULL CHECK(amount_cents>0), non_withdrawable boolean NOT NULL,
 occurred_at bigint NOT NULL, data jsonb NOT NULL,
 PRIMARY KEY(world_id,event_id), UNIQUE(world_id,recipient_id,invitee_id,reward_key),
 FOREIGN KEY(world_id,recipient_id) REFERENCES characters(world_id,id),
 FOREIGN KEY(world_id,invitee_id) REFERENCES characters(world_id,id),
 FOREIGN KEY(world_id,event_id) REFERENCES referral_audit(world_id,id)
);
CREATE INDEX referral_rewards_recipient_idx ON referral_reward_ledger(world_id,recipient_id,occurred_at DESC);
