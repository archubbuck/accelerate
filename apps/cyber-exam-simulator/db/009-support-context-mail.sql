ALTER TABLE simulator_support_ticket ADD COLUMN question_id text
  CHECK (question_id IS NULL OR (attempt IS NOT NULL AND char_length(question_id) BETWEEN 1 AND 100));

CREATE TABLE simulator_support_mail (
  id text PRIMARY KEY,
  tenant text NOT NULL,
  learner uuid NOT NULL,
  ticket_id uuid NOT NULL,
  reference bigint NOT NULL,
  kind text NOT NULL CHECK (kind IN ('new-ticket', 'staff-reply')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  first_attempt_at timestamptz,
  last_attempt_at timestamptz,
  envelope jsonb,
  provider_reference text,
  delivered_at timestamptz,
  FOREIGN KEY (tenant, learner, ticket_id) REFERENCES simulator_support_ticket (tenant, learner, id)
);

CREATE INDEX simulator_support_mail_pending
  ON simulator_support_mail (tenant, created_at, id) WHERE delivered_at IS NULL;

ALTER TABLE simulator_support_mail ENABLE ROW LEVEL SECURITY;
ALTER TABLE simulator_support_mail FORCE ROW LEVEL SECURITY;
CREATE POLICY simulator_support_mail_scope ON simulator_support_mail USING (
  tenant = current_setting('exam.tenant', true)
  AND (learner::text = current_setting('exam.learner', true)
    OR NULLIF(current_setting('exam.support_staff', true), '') IS NOT NULL)
);

GRANT SELECT, INSERT ON simulator_support_mail TO exam_runtime;
GRANT UPDATE (first_attempt_at, last_attempt_at, envelope, provider_reference, delivered_at) ON simulator_support_mail TO exam_runtime;
