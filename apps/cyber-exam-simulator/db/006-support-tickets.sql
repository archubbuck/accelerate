CREATE TABLE simulator_support_ticket (
  id uuid PRIMARY KEY,
  reference bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  tenant text NOT NULL,
  learner uuid NOT NULL,
  submission_key uuid NOT NULL,
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 120),
  category text NOT NULL CHECK (category IN ('technical', 'exam', 'question', 'readiness', 'study-resource', 'account', 'other')),
  priority text NOT NULL CHECK (priority IN ('low', 'medium', 'high')),
  description text NOT NULL CHECK (char_length(description) BETWEEN 1 AND 4000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'waiting', 'resolved')),
  attempt uuid,
  readiness_report uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant, learner, submission_key),
  CHECK (num_nonnulls(attempt, readiness_report) <= 1),
  FOREIGN KEY (tenant, learner) REFERENCES simulator_membership (tenant, learner),
  FOREIGN KEY (tenant, learner, attempt) REFERENCES simulator_attempt (tenant, learner, id),
  FOREIGN KEY (tenant, learner, readiness_report) REFERENCES simulator_readiness_report (tenant, learner, source_attempt)
);

CREATE INDEX simulator_support_history
  ON simulator_support_ticket (tenant, learner, updated_at DESC, reference DESC);

ALTER TABLE simulator_support_ticket ENABLE ROW LEVEL SECURITY;
ALTER TABLE simulator_support_ticket FORCE ROW LEVEL SECURITY;
CREATE POLICY simulator_support_ticket_scope ON simulator_support_ticket
  USING (tenant = current_setting('exam.tenant', true) AND learner::text = current_setting('exam.learner', true))
  WITH CHECK (tenant = current_setting('exam.tenant', true) AND learner::text = current_setting('exam.learner', true));

GRANT SELECT, INSERT ON simulator_support_ticket TO exam_runtime;
