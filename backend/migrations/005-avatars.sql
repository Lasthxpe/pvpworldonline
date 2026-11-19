CREATE TABLE avatar_images (
 world_id text NOT NULL REFERENCES worlds(id), owner_id text NOT NULL,
 id text NOT NULL CHECK(id ~ '^[a-f0-9]{64}$'), body bytea NOT NULL CHECK(octet_length(body)<=32768),
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(world_id,owner_id,id),
 FOREIGN KEY(world_id,owner_id) REFERENCES characters(world_id,id)
);
CREATE INDEX avatar_image_lookup ON avatar_images(world_id,id);
