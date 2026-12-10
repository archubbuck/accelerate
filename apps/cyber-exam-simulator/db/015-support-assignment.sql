BEGIN;

CREATE TABLE simulator_support_assignment (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant text NOT NULL,
  learner uuid NOT NULL,
  ticket_id uuid NOT NULL,
  actor uuid NOT NULL,
  assignee uuid,
  submission_key uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (tenant, learner, ticket_id) REFERENCES simulator_support_ticket (tenant, learner, id),
  UNIQUE (ticket_id, actor, submission_key)
);
CREATE INDEX simulator_support_assignment_latest ON simulator_support_assignment (tenant, ticket_id, id DESC);

ALTER TABLE simulator_support_assignment ENABLE ROW LEVEL SECURITY;
ALTER TABLE simulator_support_assignment FORCE ROW LEVEL SECURITY;
CREATE POLICY simulator_support_assignment_read ON simulator_support_assignment FOR SELECT TO exam_runtime
  USING (tenant = current_setting('exam.tenant', true)
    AND NULLIF(current_setting('exam.support_staff', true), '') IS NOT NULL);
CREATE POLICY simulator_support_assignment_append ON simulator_support_assignment FOR INSERT TO exam_runtime
  WITH CHECK (tenant = current_setting('exam.tenant', true) AND actor::text = current_setting('exam.support_staff', true));
GRANT SELECT ON simulator_support_assignment TO exam_runtime;
GRANT INSERT (tenant, learner, ticket_id, actor, assignee, submission_key)
  ON simulator_support_assignment TO exam_runtime;

COMMIT;
