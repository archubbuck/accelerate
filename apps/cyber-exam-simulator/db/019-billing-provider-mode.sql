ALTER TABLE simulator_billing ADD COLUMN IF NOT EXISTS live_mode boolean NOT NULL DEFAULT false;
