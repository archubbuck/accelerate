BEGIN;

CREATE POLICY simulator_membership_roster_read ON simulator_membership FOR SELECT TO exam_runtime
  USING (tenant = current_setting('exam.tenant', true)
    AND NULLIF(current_setting('exam.roster_admin', true), '') IS NOT NULL);

CREATE POLICY simulator_invitation_roster_read ON simulator_learner_invitation FOR SELECT TO exam_runtime
  USING (tenant = current_setting('exam.tenant', true) AND learner IS NOT NULL
    AND NULLIF(current_setting('exam.roster_admin', true), '') IS NOT NULL);

CREATE POLICY simulator_billing_roster_read ON simulator_billing FOR SELECT TO exam_runtime
  USING (tenant = current_setting('exam.tenant', true)
    AND NULLIF(current_setting('exam.roster_admin', true), '') IS NOT NULL);

COMMIT;
