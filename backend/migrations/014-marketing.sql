-- First-party aggregate reporting. No email addresses, names or raw IPs.
CREATE TABLE marketing_settings (
 world_id text PRIMARY KEY REFERENCES worlds(id), started_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE marketing_visits (
 world_id text NOT NULL REFERENCES worlds(id), id uuid NOT NULL,
 visitor_hash text NOT NULL, visited_at timestamptz NOT NULL DEFAULT now(),
 source text NOT NULL, medium text NOT NULL DEFAULT '', campaign text NOT NULL DEFAULT '',
 content text NOT NULL DEFAULT '', device text NOT NULL CHECK(device IN ('phone','tablet','desktop')),
 PRIMARY KEY(world_id,id)
);
CREATE INDEX marketing_visits_date_idx ON marketing_visits(world_id,visited_at);
CREATE INDEX marketing_visits_visitor_idx ON marketing_visits(world_id,visitor_hash,visited_at);
CREATE TABLE marketing_registrations (
 world_id text NOT NULL REFERENCES worlds(id), id text NOT NULL, character_id text,
 registered_at timestamptz NOT NULL, method text NOT NULL CHECK(method IN ('guest','email','google')),
 visitor_hash text, visit_id uuid, source text NOT NULL DEFAULT 'unknown', medium text NOT NULL DEFAULT '', campaign text NOT NULL DEFAULT '',
 first_capture_at timestamptz, level3_at timestamptz, level10_at timestamptz,
 PRIMARY KEY(world_id,id), UNIQUE(world_id,character_id)
);
CREATE INDEX marketing_registrations_date_idx ON marketing_registrations(world_id,registered_at);
CREATE TABLE marketing_activity (
 world_id text NOT NULL REFERENCES worlds(id), day date NOT NULL, character_id text NOT NULL,
 PRIMARY KEY(world_id,day,character_id)
);
CREATE INDEX marketing_activity_player_idx ON marketing_activity(world_id,character_id,day);
CREATE TABLE marketing_admin_sessions (
 world_id text NOT NULL REFERENCES worlds(id), token_hash text NOT NULL,
 expires_at timestamptz NOT NULL, PRIMARY KEY(world_id,token_hash)
);
