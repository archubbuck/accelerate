CREATE TABLE simulator_production_access (
  tenant text NOT NULL,
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 255),
  learner_id uuid,
  support_staff_id uuid,
  revoked_at timestamptz,
  PRIMARY KEY (tenant, subject),
  UNIQUE (tenant, learner_id),
  UNIQUE (tenant, support_staff_id),
  FOREIGN KEY (tenant, learner_id) REFERENCES simulator_membership (tenant, learner),
  CHECK (learner_id IS NOT NULL OR support_staff_id IS NOT NULL)
);

ALTER TABLE simulator_production_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE simulator_production_access FORCE ROW LEVEL SECURITY;

CREATE POLICY simulator_production_access_scope ON simulator_production_access
  FOR SELECT TO exam_runtime USING (
    tenant = current_setting('exam.tenant', true)
    AND revoked_at IS NULL
    AND (
      subject = current_setting('exam.identity_subject', true)
      OR learner_id::text = current_setting('exam.learner', true)
    )
  );

CREATE POLICY simulator_production_access_owner ON simulator_production_access
  TO CURRENT_USER USING (true) WITH CHECK (true);

GRANT SELECT ON simulator_production_access TO exam_runtime;
