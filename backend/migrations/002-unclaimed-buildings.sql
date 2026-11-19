-- Released contested buildings retain loot cooldowns with no current owner.
ALTER TABLE building_ownership ALTER COLUMN owner_id DROP NOT NULL;
