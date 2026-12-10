CREATE TABLE simulator_report_email (
  tenant text NOT NULL,
  learner uuid NOT NULL,
  attempt uuid NOT NULL,
  channel text NOT NULL CHECK (channel IN ('capture', 'resend')),
  recipient text NOT NULL,
  subject text NOT NULL,
  body text NOT NULL,
  attachment bytea NOT NULL,
  provider_reference text,
  created_at timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz,
  PRIMARY KEY (tenant, learner, attempt),
  FOREIGN KEY (tenant, learner, attempt) REFERENCES simulator_attempt (tenant, learner, id)
);

ALTER TABLE simulator_report_email ENABLE ROW LEVEL SECURITY;
ALTER TABLE simulator_report_email FORCE ROW LEVEL SECURITY;
CREATE POLICY simulator_report_email_scope ON simulator_report_email
  USING (tenant = current_setting('exam.tenant', true) AND learner::text = current_setting('exam.learner', true))
  WITH CHECK (tenant = current_setting('exam.tenant', true) AND learner::text = current_setting('exam.learner', true));

GRANT SELECT, INSERT, UPDATE (provider_reference, accepted_at) ON simulator_report_email TO exam_runtime;
