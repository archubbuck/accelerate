BEGIN;

DROP POLICY IF EXISTS simulator_membership_dashboard ON simulator_membership;
CREATE POLICY simulator_membership_dashboard ON simulator_membership FOR SELECT TO exam_runtime
  USING (tenant = current_setting('exam.tenant', true)
    AND NULLIF(current_setting('exam.dashboard_reader', true), '') IS NOT NULL);

DROP POLICY IF EXISTS simulator_attempt_dashboard ON simulator_attempt;
CREATE POLICY simulator_attempt_dashboard ON simulator_attempt FOR SELECT TO exam_runtime
  USING (tenant = current_setting('exam.tenant', true)
    AND mode = 'exam' AND status = 'submitted'
    AND NULLIF(current_setting('exam.dashboard_reader', true), '') IS NOT NULL);

DROP POLICY IF EXISTS simulator_support_ticket_dashboard ON simulator_support_ticket;
CREATE POLICY simulator_support_ticket_dashboard ON simulator_support_ticket FOR SELECT TO exam_runtime
  USING (tenant = current_setting('exam.tenant', true)
    AND status = 'open'
    AND NULLIF(current_setting('exam.dashboard_reader', true), '') IS NOT NULL);

COMMIT;
