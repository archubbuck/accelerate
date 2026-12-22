BEGIN;

CREATE TABLE simulator_learner_invitation (
  id uuid PRIMARY KEY,
  tenant text NOT NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
  email text NOT NULL CHECK (char_length(email) BETWEEN 3 AND 254 AND email = lower(email)),
  token_digest text NOT NULL CHECK (token_digest ~ '^[0-9a-f]{64}$'),
  nonce uuid NOT NULL,
  invited_by uuid NOT NULL,
  invited_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  learner uuid,
  UNIQUE (tenant, email),
  UNIQUE (tenant, token_digest),
  UNIQUE (tenant, learner),
  FOREIGN KEY (tenant, learner) REFERENCES simulator_membership (tenant, learner),
  CHECK ((accepted_at IS NULL) = (learner IS NULL)),
  CHECK (expires_at > invited_at)
);

ALTER TABLE simulator_learner_invitation ENABLE ROW LEVEL SECURITY;
ALTER TABLE simulator_learner_invitation FORCE ROW LEVEL SECURITY;

CREATE POLICY simulator_membership_directory_read ON simulator_membership FOR SELECT TO exam_runtime
  USING (tenant = current_setting('exam.tenant', true)
    AND NULLIF(current_setting('exam.directory_admin', true), '') IS NOT NULL);

CREATE POLICY simulator_invitation_read ON simulator_learner_invitation FOR SELECT TO exam_runtime
  USING (tenant = current_setting('exam.tenant', true)
    AND (NULLIF(current_setting('exam.directory_admin', true), '') IS NOT NULL
      OR token_digest = current_setting('exam.invite_claim', true)));

CREATE POLICY simulator_invitation_issue ON simulator_learner_invitation FOR INSERT TO exam_runtime
  WITH CHECK (tenant = current_setting('exam.tenant', true)
    AND invited_by::text = current_setting('exam.directory_admin', true)
    AND learner IS NULL AND accepted_at IS NULL);

CREATE POLICY simulator_invitation_renew ON simulator_learner_invitation FOR UPDATE TO exam_runtime
  USING (tenant = current_setting('exam.tenant', true)
    AND NULLIF(current_setting('exam.directory_admin', true), '') IS NOT NULL
    AND accepted_at IS NULL AND expires_at <= clock_timestamp())
  WITH CHECK (tenant = current_setting('exam.tenant', true)
    AND invited_by::text = current_setting('exam.directory_admin', true)
    AND learner IS NULL AND accepted_at IS NULL);

CREATE POLICY simulator_invitation_accept ON simulator_learner_invitation FOR UPDATE TO exam_runtime
  USING (tenant = current_setting('exam.tenant', true)
    AND token_digest = current_setting('exam.invite_claim', true)
    AND accepted_at IS NULL AND expires_at > clock_timestamp())
  WITH CHECK (tenant = current_setting('exam.tenant', true)
    AND token_digest = current_setting('exam.invite_claim', true)
    AND learner::text = current_setting('exam.learner', true)
    AND accepted_at IS NOT NULL);

GRANT SELECT ON simulator_learner_invitation TO exam_runtime;
GRANT INSERT (id, tenant, name, email, token_digest, nonce, invited_by, expires_at),
  UPDATE (name, token_digest, nonce, invited_by, invited_at, expires_at, learner, accepted_at)
  ON simulator_learner_invitation TO exam_runtime;

COMMIT;
