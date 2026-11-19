CREATE TABLE commerce_events (
 world_id text NOT NULL REFERENCES worlds(id),id uuid NOT NULL,character_id text,session_id uuid NOT NULL,
 kind text NOT NULL,product_id text,placement text NOT NULL,variant text NOT NULL,at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(world_id,id)
);
CREATE INDEX commerce_events_period ON commerce_events(world_id,at);
CREATE TABLE commerce_sales (
 world_id text NOT NULL REFERENCES worlds(id),id text NOT NULL,character_id text,product_id text NOT NULL,
 price_cents bigint NOT NULL CHECK(price_cents>=0),paid_cents bigint NOT NULL CHECK(paid_cents>=0),bonus_cents bigint NOT NULL CHECK(bonus_cents>=0),
 gift boolean NOT NULL,session_id uuid,placement text NOT NULL,variant text NOT NULL,premium_before bigint NOT NULL DEFAULT 0,premium_after bigint NOT NULL DEFAULT 0,at timestamptz NOT NULL,
 PRIMARY KEY(world_id,id),CHECK(paid_cents+bonus_cents=price_cents)
);
CREATE INDEX commerce_sales_period ON commerce_sales(world_id,at);
CREATE TABLE commerce_reporting_start(world_id text PRIMARY KEY REFERENCES worlds(id),started_at timestamptz NOT NULL DEFAULT now());
