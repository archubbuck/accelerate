CREATE TABLE simulator_membership (
  tenant text NOT NULL,
  learner uuid NOT NULL,
  PRIMARY KEY (tenant, learner)
);

CREATE TABLE simulator_attempt (
  id uuid PRIMARY KEY,
  tenant text NOT NULL,
  learner uuid NOT NULL,
  mode text NOT NULL CHECK (mode IN ('exam', 'study')),
  status text NOT NULL CHECK (status IN ('active', 'submitted', 'abandoned', 'expired')),
  cursor integer NOT NULL DEFAULT 0,
  started_at timestamptz NOT NULL DEFAULT now(),
  deadline timestamptz,
  finished_at timestamptz,
  questions jsonb NOT NULL,
  answers jsonb NOT NULL DEFAULT '{}',
  flags jsonb NOT NULL DEFAULT '[]',
  revealed jsonb NOT NULL DEFAULT '[]',
  revision integer NOT NULL DEFAULT 0,
  FOREIGN KEY (tenant, learner) REFERENCES simulator_membership (tenant, learner)
);

CREATE UNIQUE INDEX simulator_active_exam
  ON simulator_attempt (tenant, learner) WHERE status = 'active' AND mode = 'exam';
CREATE INDEX simulator_history ON simulator_attempt (tenant, learner, started_at DESC);

ALTER TABLE simulator_membership ENABLE ROW LEVEL SECURITY;
ALTER TABLE simulator_membership FORCE ROW LEVEL SECURITY;
CREATE POLICY simulator_membership_scope ON simulator_membership
  USING (tenant = current_setting('exam.tenant', true) AND learner::text = current_setting('exam.learner', true))
  WITH CHECK (tenant = current_setting('exam.tenant', true) AND learner::text = current_setting('exam.learner', true));

ALTER TABLE simulator_attempt ENABLE ROW LEVEL SECURITY;
ALTER TABLE simulator_attempt FORCE ROW LEVEL SECURITY;
CREATE POLICY simulator_attempt_scope ON simulator_attempt
  USING (tenant = current_setting('exam.tenant', true) AND learner::text = current_setting('exam.learner', true))
  WITH CHECK (tenant = current_setting('exam.tenant', true) AND learner::text = current_setting('exam.learner', true));

GRANT USAGE ON SCHEMA public TO exam_runtime;
GRANT SELECT, INSERT ON simulator_membership TO exam_runtime;
GRANT SELECT, INSERT, UPDATE ON simulator_attempt TO exam_runtime;
