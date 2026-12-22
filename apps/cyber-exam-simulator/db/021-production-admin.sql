BEGIN;

ALTER TABLE simulator_production_access
  ADD COLUMN is_admin boolean NOT NULL DEFAULT false
  CHECK (NOT is_admin OR support_staff_id IS NOT NULL);

CREATE POLICY simulator_membership_production_admin_read ON simulator_membership FOR SELECT TO exam_runtime
  USING (
    tenant = current_setting('exam.tenant', true)
    AND (
      NULLIF(current_setting('exam.directory_admin', true), '') IS NOT NULL
      OR NULLIF(current_setting('exam.roster_admin', true), '') IS NOT NULL
    )
  );

CREATE POLICY simulator_billing_production_admin_read ON simulator_billing FOR SELECT TO exam_runtime
  USING (
    tenant = current_setting('exam.tenant', true)
    AND NULLIF(current_setting('exam.roster_admin', true), '') IS NOT NULL
  );

COMMIT;
