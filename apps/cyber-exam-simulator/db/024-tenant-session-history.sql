BEGIN;

CREATE TABLE simulator_tenant_session (
  tenant text NOT NULL,
  person uuid NOT NULL,
  session_digest text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ended_at timestamptz,
  PRIMARY KEY (tenant, person, session_digest),
  CHECK (ended_at IS NULL OR ended_at >= started_at)
);

CREATE INDEX simulator_tenant_session_history ON simulator_tenant_session (tenant, person, started_at DESC);
ALTER TABLE simulator_tenant_session ENABLE ROW LEVEL SECURITY;
ALTER TABLE simulator_tenant_session FORCE ROW LEVEL SECURITY;

CREATE POLICY simulator_tenant_session_read ON simulator_tenant_session FOR SELECT TO exam_runtime USING (
  tenant = current_setting('exam.tenant', true) AND (
    person::text = current_setting('exam.learner', true)
    OR NULLIF(current_setting('exam.directory_admin', true), '') IS NOT NULL
  )
);
CREATE POLICY simulator_tenant_session_write ON simulator_tenant_session FOR INSERT TO exam_runtime WITH CHECK (
  tenant = current_setting('exam.tenant', true) AND person::text = current_setting('exam.learner', true)
);
CREATE POLICY simulator_tenant_session_end ON simulator_tenant_session FOR UPDATE TO exam_runtime USING (
  tenant = current_setting('exam.tenant', true) AND person::text = current_setting('exam.learner', true)
) WITH CHECK (
  tenant = current_setting('exam.tenant', true) AND person::text = current_setting('exam.learner', true)
);
GRANT SELECT, INSERT ON simulator_tenant_session TO exam_runtime;
GRANT UPDATE (ended_at) ON simulator_tenant_session TO exam_runtime;

COMMIT;
