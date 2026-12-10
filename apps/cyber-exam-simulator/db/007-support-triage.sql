CREATE UNIQUE INDEX simulator_support_ticket_scope_key
  ON simulator_support_ticket (tenant, learner, id);

CREATE INDEX simulator_support_queue
  ON simulator_support_ticket (tenant, updated_at DESC, reference DESC);

DROP POLICY simulator_support_ticket_scope ON simulator_support_ticket;

CREATE POLICY simulator_support_ticket_read ON simulator_support_ticket FOR SELECT USING (
  tenant = current_setting('exam.tenant', true)
  AND (learner::text = current_setting('exam.learner', true)
    OR NULLIF(current_setting('exam.support_staff', true), '') IS NOT NULL)
);

CREATE POLICY simulator_support_ticket_create ON simulator_support_ticket FOR INSERT WITH CHECK (
  tenant = current_setting('exam.tenant', true)
  AND learner::text = current_setting('exam.learner', true)
  AND status = 'open'
);

CREATE POLICY simulator_support_ticket_update ON simulator_support_ticket FOR UPDATE USING (
  tenant = current_setting('exam.tenant', true)
  AND (NULLIF(current_setting('exam.support_staff', true), '') IS NOT NULL
    OR (learner::text = current_setting('exam.learner', true) AND status IN ('open', 'waiting')))
) WITH CHECK (
  tenant = current_setting('exam.tenant', true)
  AND (NULLIF(current_setting('exam.support_staff', true), '') IS NOT NULL
    OR (learner::text = current_setting('exam.learner', true) AND status = 'open'))
);

GRANT UPDATE (status, updated_at) ON simulator_support_ticket TO exam_runtime;

CREATE TABLE simulator_support_event (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ticket_id uuid NOT NULL,
  tenant text NOT NULL,
  learner uuid NOT NULL,
  actor uuid NOT NULL,
  actor_role text NOT NULL CHECK (actor_role IN ('learner', 'staff')),
  submission_key uuid,
  kind text NOT NULL CHECK (kind IN ('reply', 'status')),
  message text,
  status text CHECK (status IN ('open', 'waiting', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (tenant, learner, ticket_id) REFERENCES simulator_support_ticket (tenant, learner, id),
  CHECK (
    (kind = 'reply' AND submission_key IS NOT NULL AND message IS NOT NULL
      AND char_length(message) BETWEEN 1 AND 4000 AND status IS NULL)
    OR (kind = 'status' AND message IS NULL AND status IS NOT NULL
      AND ((actor_role = 'staff' AND submission_key IS NOT NULL)
        OR (actor_role = 'learner' AND status = 'open' AND submission_key IS NULL)))
  ),
  UNIQUE (ticket_id, actor_role, actor, submission_key)
);

CREATE INDEX simulator_support_event_thread ON simulator_support_event (ticket_id, id);

ALTER TABLE simulator_support_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE simulator_support_event FORCE ROW LEVEL SECURITY;

CREATE POLICY simulator_support_event_read ON simulator_support_event FOR SELECT USING (
  tenant = current_setting('exam.tenant', true)
  AND (learner::text = current_setting('exam.learner', true)
    OR NULLIF(current_setting('exam.support_staff', true), '') IS NOT NULL)
);

CREATE POLICY simulator_support_event_append ON simulator_support_event FOR INSERT WITH CHECK (
  tenant = current_setting('exam.tenant', true)
  AND ((actor_role = 'learner' AND learner::text = current_setting('exam.learner', true) AND actor = learner)
    OR (actor_role = 'staff' AND actor::text = current_setting('exam.support_staff', true)))
);

GRANT SELECT, INSERT ON simulator_support_event TO exam_runtime;
