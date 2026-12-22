BEGIN;

CREATE TABLE simulator_feedback (
  id uuid PRIMARY KEY,
  tenant text NOT NULL,
  learner uuid NOT NULL,
  submission_key uuid NOT NULL,
  type text NOT NULL CHECK (type IN ('platform', 'exam', 'feature', 'bug')),
  rating smallint CHECK (rating BETWEEN 1 AND 5),
  recommendation smallint CHECK (recommendation BETWEEN 0 AND 10),
  classification text CHECK (classification IN ('general', 'content', 'usability', 'performance', 'access', 'suggestion', 'other')),
  comment text NOT NULL CHECK (char_length(comment) <= 2000),
  attempt_id uuid REFERENCES simulator_attempt (id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (tenant, learner) REFERENCES simulator_membership (tenant, learner),
  UNIQUE (tenant, learner, submission_key),
  CHECK ((type = 'platform' AND rating IS NOT NULL)
    OR (type <> 'platform' AND recommendation IS NULL AND btrim(comment) <> '')),
  CHECK (attempt_id IS NULL OR type IN ('exam', 'bug'))
);

CREATE INDEX simulator_feedback_history
  ON simulator_feedback (tenant, learner, created_at DESC, id DESC);

ALTER TABLE simulator_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE simulator_feedback FORCE ROW LEVEL SECURITY;
CREATE POLICY simulator_feedback_scope ON simulator_feedback
  USING (tenant = current_setting('exam.tenant', true) AND learner::text = current_setting('exam.learner', true))
  WITH CHECK (tenant = current_setting('exam.tenant', true) AND learner::text = current_setting('exam.learner', true));

GRANT SELECT, INSERT ON simulator_feedback TO exam_runtime;

COMMIT;
