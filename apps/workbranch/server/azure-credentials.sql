CREATE TABLE IF NOT EXISTS workbranch_azure_connections (
  owner_id text PRIMARY KEY,
  connection_id uuid NOT NULL,
  organization text NOT NULL,
  project text NOT NULL,
  secret text NOT NULL
);

ALTER TABLE workbranch_azure_connections
  ADD COLUMN IF NOT EXISTS write_enabled boolean NOT NULL DEFAULT false;
