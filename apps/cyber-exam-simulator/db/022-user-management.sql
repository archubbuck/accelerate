BEGIN;

CREATE TABLE simulator_learner_access (
  tenant text NOT NULL,
  learner uuid NOT NULL,
  name text CHECK (name IS NULL OR char_length(name) BETWEEN 1 AND 100),
  state text NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'suspended', 'removed')),
  membership text NOT NULL DEFAULT 'default' CHECK (membership IN ('default', 'trial', 'basic')),
  access_through date,
  restrictions jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(restrictions) = 'object'),
  revision integer NOT NULL CHECK (revision > 0),
  PRIMARY KEY (tenant, learner),
  FOREIGN KEY (tenant, learner) REFERENCES simulator_membership (tenant, learner)
);

CREATE TABLE simulator_user_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant text NOT NULL,
  target uuid NOT NULL,
  actor uuid NOT NULL,
  operation text NOT NULL,
  changes jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX simulator_user_audit_history ON simulator_user_audit (tenant, target, id DESC);

ALTER TABLE simulator_learner_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE simulator_learner_access FORCE ROW LEVEL SECURITY;
ALTER TABLE simulator_user_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE simulator_user_audit FORCE ROW LEVEL SECURITY;

CREATE POLICY simulator_learner_access_read ON simulator_learner_access FOR SELECT TO exam_runtime USING (
  tenant = current_setting('exam.tenant', true)
  AND (
    learner::text = current_setting('exam.learner', true)
    OR NULLIF(current_setting('exam.directory_admin', true), '') IS NOT NULL
    OR NULLIF(current_setting('exam.roster_admin', true), '') IS NOT NULL
    OR EXISTS (
      SELECT 1 FROM simulator_production_access AS identity
      WHERE identity.tenant = simulator_learner_access.tenant AND identity.learner_id = simulator_learner_access.learner
        AND identity.subject = current_setting('exam.identity_subject', true)
    )
  )
);
CREATE POLICY simulator_learner_access_manage ON simulator_learner_access TO exam_runtime USING (
  tenant = current_setting('exam.tenant', true) AND NULLIF(current_setting('exam.directory_admin', true), '') IS NOT NULL
) WITH CHECK (
  tenant = current_setting('exam.tenant', true) AND NULLIF(current_setting('exam.directory_admin', true), '') IS NOT NULL
);

CREATE POLICY simulator_user_audit_read ON simulator_user_audit FOR SELECT TO exam_runtime USING (
  tenant = current_setting('exam.tenant', true) AND NULLIF(current_setting('exam.directory_admin', true), '') IS NOT NULL
);
CREATE POLICY simulator_user_audit_record ON simulator_user_audit FOR INSERT TO exam_runtime WITH CHECK (
  tenant = current_setting('exam.tenant', true)
  AND (actor::text = current_setting('exam.directory_admin', true) OR EXISTS (
    SELECT 1 FROM simulator_learner_invitation AS invite
    WHERE invite.tenant = simulator_user_audit.tenant AND invite.id = simulator_user_audit.target
      AND invite.learner = actor AND invite.token_digest = current_setting('exam.invite_claim', true)
      AND operation = 'invitation-accepted'
  ))
);

CREATE POLICY simulator_identity_directory_read ON simulator_production_access FOR SELECT TO exam_runtime USING (
  tenant = current_setting('exam.tenant', true)
  AND (NULLIF(current_setting('exam.directory_admin', true), '') IS NOT NULL
    OR NULLIF(current_setting('exam.roster_admin', true), '') IS NOT NULL)
);
CREATE POLICY simulator_identity_invitation_claim ON simulator_production_access FOR INSERT TO exam_runtime WITH CHECK (
  tenant = current_setting('exam.tenant', true) AND subject = current_setting('exam.identity_subject', true)
  AND learner_id::text = current_setting('exam.learner', true)
  AND support_staff_id IS NULL AND NOT is_admin AND revoked_at IS NULL
  AND EXISTS (
    SELECT 1 FROM simulator_learner_invitation AS invite
    WHERE invite.tenant = simulator_production_access.tenant AND invite.learner = learner_id
      AND invite.token_digest = current_setting('exam.invite_claim', true) AND invite.accepted_at IS NOT NULL
  )
);

ALTER TABLE simulator_learner_invitation ADD COLUMN revoked_at timestamptz;
CREATE POLICY simulator_invitation_cancel ON simulator_learner_invitation FOR UPDATE TO exam_runtime USING (
  tenant = current_setting('exam.tenant', true) AND NULLIF(current_setting('exam.directory_admin', true), '') IS NOT NULL
  AND learner IS NULL AND accepted_at IS NULL AND revoked_at IS NULL
) WITH CHECK (
  tenant = current_setting('exam.tenant', true) AND NULLIF(current_setting('exam.directory_admin', true), '') IS NOT NULL
  AND learner IS NULL AND accepted_at IS NULL AND revoked_at IS NOT NULL
);
DROP POLICY simulator_invitation_renew ON simulator_learner_invitation;
CREATE POLICY simulator_invitation_renew ON simulator_learner_invitation FOR UPDATE TO exam_runtime USING (
  tenant = current_setting('exam.tenant', true) AND NULLIF(current_setting('exam.directory_admin', true), '') IS NOT NULL
  AND accepted_at IS NULL AND (expires_at <= clock_timestamp() OR revoked_at IS NOT NULL)
) WITH CHECK (
  tenant = current_setting('exam.tenant', true) AND invited_by::text = current_setting('exam.directory_admin', true)
  AND learner IS NULL AND accepted_at IS NULL AND revoked_at IS NULL
);
DROP POLICY simulator_invitation_accept ON simulator_learner_invitation;
CREATE POLICY simulator_invitation_accept ON simulator_learner_invitation FOR UPDATE TO exam_runtime USING (
  tenant = current_setting('exam.tenant', true) AND token_digest = current_setting('exam.invite_claim', true)
  AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > clock_timestamp()
) WITH CHECK (
  tenant = current_setting('exam.tenant', true) AND token_digest = current_setting('exam.invite_claim', true)
  AND learner::text = current_setting('exam.learner', true) AND accepted_at IS NOT NULL AND revoked_at IS NULL
);

GRANT SELECT, INSERT, UPDATE ON simulator_learner_access TO exam_runtime;
GRANT SELECT, INSERT ON simulator_user_audit TO exam_runtime;
GRANT INSERT (tenant, subject, learner_id) ON simulator_production_access TO exam_runtime;
GRANT UPDATE (revoked_at) ON simulator_learner_invitation TO exam_runtime;

COMMIT;
