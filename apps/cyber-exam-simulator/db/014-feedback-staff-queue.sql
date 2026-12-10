BEGIN;

CREATE UNIQUE INDEX simulator_feedback_tenant_id ON simulator_feedback (tenant, id);
CREATE INDEX simulator_feedback_staff_history ON simulator_feedback (tenant, created_at DESC, id DESC);

CREATE POLICY simulator_feedback_staff_read ON simulator_feedback FOR SELECT USING (
  tenant = current_setting('exam.tenant', true)
  AND NULLIF(current_setting('exam.support_staff', true), '') IS NOT NULL
);

CREATE TABLE simulator_feedback_review (
  tenant text NOT NULL,
  feedback_id uuid NOT NULL,
  reviewer uuid NOT NULL,
  reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant, feedback_id),
  FOREIGN KEY (tenant, feedback_id) REFERENCES simulator_feedback (tenant, id)
);

ALTER TABLE simulator_feedback_review ENABLE ROW LEVEL SECURITY;
ALTER TABLE simulator_feedback_review FORCE ROW LEVEL SECURITY;

CREATE POLICY simulator_feedback_review_read ON simulator_feedback_review FOR SELECT USING (
  tenant = current_setting('exam.tenant', true)
  AND NULLIF(current_setting('exam.support_staff', true), '') IS NOT NULL
);

CREATE POLICY simulator_feedback_review_create ON simulator_feedback_review FOR INSERT WITH CHECK (
  tenant = current_setting('exam.tenant', true)
  AND reviewer::text = current_setting('exam.support_staff', true)
);

GRANT SELECT ON simulator_feedback_review TO exam_runtime;
GRANT INSERT (tenant, feedback_id, reviewer) ON simulator_feedback_review TO exam_runtime;

COMMIT;
