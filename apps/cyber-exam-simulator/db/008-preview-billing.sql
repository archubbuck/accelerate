CREATE TABLE simulator_billing (
  tenant text NOT NULL,
  learner uuid NOT NULL,
  stripe_customer text NOT NULL UNIQUE,
  stripe_subscription text UNIQUE,
  paid_through timestamptz,
  subscription_status text,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  PRIMARY KEY (tenant, learner),
  FOREIGN KEY (tenant, learner) REFERENCES simulator_membership (tenant, learner)
);

ALTER TABLE simulator_billing ENABLE ROW LEVEL SECURITY;
ALTER TABLE simulator_billing FORCE ROW LEVEL SECURITY;
CREATE POLICY simulator_billing_scope ON simulator_billing
  USING (tenant = current_setting('exam.tenant', true) AND learner::text = current_setting('exam.learner', true))
  WITH CHECK (tenant = current_setting('exam.tenant', true) AND learner::text = current_setting('exam.learner', true));

GRANT SELECT, INSERT, UPDATE ON simulator_billing TO exam_runtime;

ALTER TABLE simulator_attempt ADD COLUMN requires_subscription boolean NOT NULL DEFAULT false;
