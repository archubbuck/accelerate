BEGIN;

CREATE TABLE simulator_certification (
  tenant text NOT NULL,
  slug text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  metadata jsonb NOT NULL,
  archived boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant, slug),
  UNIQUE (tenant, id)
);
ALTER TABLE simulator_certification ENABLE ROW LEVEL SECURITY;
ALTER TABLE simulator_certification FORCE ROW LEVEL SECURITY;
CREATE POLICY simulator_certification_read ON simulator_certification FOR SELECT TO exam_runtime
  USING (tenant = current_setting('exam.tenant', true));
CREATE POLICY simulator_certification_insert ON simulator_certification FOR INSERT TO exam_runtime
  WITH CHECK (tenant = current_setting('exam.tenant', true) AND NULLIF(current_setting('exam.roster_admin', true), '') IS NOT NULL);
CREATE POLICY simulator_certification_update ON simulator_certification FOR UPDATE TO exam_runtime
  USING (tenant = current_setting('exam.tenant', true) AND NULLIF(current_setting('exam.roster_admin', true), '') IS NOT NULL)
  WITH CHECK (tenant = current_setting('exam.tenant', true) AND NULLIF(current_setting('exam.roster_admin', true), '') IS NOT NULL);
GRANT SELECT, INSERT, UPDATE ON simulator_certification TO exam_runtime;
ALTER TABLE simulator_attempt ADD COLUMN passing_score integer NOT NULL DEFAULT 70 CHECK (passing_score BETWEEN 1 AND 100);
COMMIT;
