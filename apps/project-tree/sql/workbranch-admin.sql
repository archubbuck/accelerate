-- Authorization tables match the Accelerate identity PostgreSQL adapter and audit API.
-- Apply this migration before using PostgresAuthorizationStore.
CREATE TABLE IF NOT EXISTS authorization_roles (
  id text PRIMARY KEY,
  role_key text NOT NULL UNIQUE,
  name text NOT NULL,
  active boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS authorization_role_permissions (
  role_id text NOT NULL REFERENCES authorization_roles(id) ON DELETE CASCADE,
  permission_key text NOT NULL,
  PRIMARY KEY (role_id, permission_key)
);
CREATE TABLE IF NOT EXISTS authorization_user_roles (
  user_id text NOT NULL,
  role_id text NOT NULL REFERENCES authorization_roles(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, role_id)
);
CREATE INDEX IF NOT EXISTS authorization_user_roles_role_idx ON authorization_user_roles(role_id);
-- Additive migration for audited administrative mutations.
CREATE TABLE IF NOT EXISTS authorization_audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  actor_id text NOT NULL,
  action text NOT NULL CHECK (action IN ('role.create', 'role.activate', 'role.deactivate', 'permission.grant', 'permission.revoke', 'role.assign', 'role.unassign')),
  target_id text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS authorization_audit_events_occurred_at_idx ON authorization_audit_events (occurred_at DESC);
CREATE INDEX IF NOT EXISTS authorization_audit_events_actor_idx ON authorization_audit_events (actor_id, occurred_at DESC);
CREATE TABLE IF NOT EXISTS workbranch_admin_users (
  id text PRIMARY KEY,
  name text NOT NULL,
  active boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS workbranch_admin_keys (
  id text PRIMARY KEY,
  prefix text NOT NULL UNIQUE,
  hash text NOT NULL,
  subject_id text NOT NULL REFERENCES workbranch_admin_users(id),
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);

CREATE TABLE IF NOT EXISTS workbranch_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at timestamptz NOT NULL,
  level text NOT NULL,
  service text NOT NULL,
  message text NOT NULL,
  request_id text,
  trace_id text
);
CREATE INDEX IF NOT EXISTS workbranch_logs_time_idx ON workbranch_logs (occurred_at DESC);
CREATE INDEX IF NOT EXISTS workbranch_logs_request_idx ON workbranch_logs (request_id);
CREATE INDEX IF NOT EXISTS workbranch_logs_trace_idx ON workbranch_logs (trace_id);
