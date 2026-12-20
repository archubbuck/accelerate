BEGIN;
CREATE TABLE simulator_question_override (
  tenant text NOT NULL,
  track text NOT NULL,
  tier text NOT NULL CHECK (tier IN ('free', 'subscription')),
  id text NOT NULL,
  content jsonb NOT NULL CHECK (jsonb_typeof(content) = 'object'),
  archived boolean NOT NULL DEFAULT false,
  revision integer NOT NULL CHECK (revision > 0),
  PRIMARY KEY (tenant, track, tier, id)
);
CREATE TABLE simulator_question_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant text NOT NULL,
  track text NOT NULL,
  tier text NOT NULL,
  question_id text NOT NULL,
  actor uuid NOT NULL,
  operation text NOT NULL CHECK (operation IN ('create', 'edit', 'archive', 'restore')),
  before_content jsonb,
  after_content jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX simulator_question_audit_history ON simulator_question_audit (tenant, track, tier, question_id, id DESC);
ALTER TABLE simulator_question_override ENABLE ROW LEVEL SECURITY;
ALTER TABLE simulator_question_override FORCE ROW LEVEL SECURITY;
ALTER TABLE simulator_question_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE simulator_question_audit FORCE ROW LEVEL SECURITY;
CREATE POLICY question_override_read ON simulator_question_override FOR SELECT TO exam_runtime USING (
  tenant = current_setting('exam.tenant', true)
  AND (NULLIF(current_setting('exam.learner', true), '') IS NOT NULL OR NULLIF(current_setting('exam.question_admin', true), '') IS NOT NULL)
);
CREATE POLICY question_override_manage ON simulator_question_override FOR ALL TO exam_runtime USING (
  tenant = current_setting('exam.tenant', true) AND NULLIF(current_setting('exam.question_admin', true), '') IS NOT NULL
) WITH CHECK (
  tenant = current_setting('exam.tenant', true) AND NULLIF(current_setting('exam.question_admin', true), '') IS NOT NULL
);
CREATE POLICY question_audit_read ON simulator_question_audit FOR SELECT TO exam_runtime USING (
  tenant = current_setting('exam.tenant', true) AND NULLIF(current_setting('exam.question_admin', true), '') IS NOT NULL
);
CREATE POLICY question_audit_insert ON simulator_question_audit FOR INSERT TO exam_runtime WITH CHECK (
  tenant = current_setting('exam.tenant', true) AND actor::text = current_setting('exam.question_admin', true)
);
GRANT SELECT, INSERT, UPDATE ON simulator_question_override TO exam_runtime;
GRANT SELECT, INSERT ON simulator_question_audit TO exam_runtime;
GRANT USAGE ON SEQUENCE simulator_question_audit_id_seq TO exam_runtime;
COMMIT;
