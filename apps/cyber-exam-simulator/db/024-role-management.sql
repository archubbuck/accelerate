BEGIN;
-- Retain staff identifiers and their historical ticket/audit references on revocation.
ALTER TABLE simulator_production_access ADD COLUMN staff_disabled boolean NOT NULL DEFAULT false;
ALTER TABLE simulator_production_access ADD CHECK (NOT staff_disabled OR (support_staff_id IS NOT NULL AND NOT is_admin));

CREATE POLICY simulator_identity_role_manager ON simulator_production_access FOR UPDATE TO exam_runtime
  USING (tenant = current_setting('exam.tenant', true) AND revoked_at IS NULL
    AND NULLIF(current_setting('exam.role_admin', true), '') IS NOT NULL
    AND support_staff_id IS DISTINCT FROM NULLIF(current_setting('exam.role_admin', true), '')::uuid)
  WITH CHECK (tenant = current_setting('exam.tenant', true) AND revoked_at IS NULL
    AND NULLIF(current_setting('exam.role_admin', true), '') IS NOT NULL
    AND support_staff_id IS DISTINCT FROM NULLIF(current_setting('exam.role_admin', true), '')::uuid);
GRANT UPDATE (support_staff_id, is_admin, staff_disabled) ON simulator_production_access TO exam_runtime;

-- Preview learners use synthetic subjects; no production identity is provisioned by this policy.
CREATE POLICY simulator_identity_preview_role_insert ON simulator_production_access FOR INSERT TO exam_runtime
  WITH CHECK (tenant = current_setting('exam.tenant', true)
    AND NULLIF(current_setting('exam.role_admin', true), '') IS NOT NULL
    AND current_setting('exam.preview_roles', true) = '1'
    AND subject = 'preview:' || learner_id::text AND support_staff_id IS NULL
    AND NOT is_admin AND NOT staff_disabled AND revoked_at IS NULL);
COMMIT;
