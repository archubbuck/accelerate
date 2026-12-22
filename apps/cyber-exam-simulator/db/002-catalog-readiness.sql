ALTER TABLE simulator_attempt ADD COLUMN track text NOT NULL DEFAULT 'isc2-cc';

CREATE INDEX simulator_track_history ON simulator_attempt (tenant, learner, track, started_at DESC);

CREATE UNIQUE INDEX simulator_attempt_scope_key ON simulator_attempt (tenant, learner, id);

CREATE TABLE simulator_readiness_report (
  tenant text NOT NULL,
  learner uuid NOT NULL,
  track text NOT NULL,
  source_attempt uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  snapshot jsonb NOT NULL,
  PRIMARY KEY (tenant, learner, source_attempt),
  FOREIGN KEY (tenant, learner, source_attempt) REFERENCES simulator_attempt (tenant, learner, id)
);

ALTER TABLE simulator_readiness_report ENABLE ROW LEVEL SECURITY;
ALTER TABLE simulator_readiness_report FORCE ROW LEVEL SECURITY;
CREATE POLICY simulator_readiness_scope ON simulator_readiness_report
  USING (tenant = current_setting('exam.tenant', true) AND learner::text = current_setting('exam.learner', true))
  WITH CHECK (tenant = current_setting('exam.tenant', true) AND learner::text = current_setting('exam.learner', true));

GRANT SELECT, INSERT ON simulator_readiness_report TO exam_runtime;
