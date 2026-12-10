BEGIN;

ALTER TABLE simulator_feedback
  DROP CONSTRAINT simulator_feedback_type_check,
  DROP CONSTRAINT simulator_feedback_check1,
  DROP CONSTRAINT simulator_feedback_attempt_id_fkey,
  ADD COLUMN question_id text,
  ADD COLUMN question_position integer,
  ADD COLUMN readiness_report uuid,
  ADD CONSTRAINT simulator_feedback_type_check
    CHECK (type IN ('platform', 'exam', 'feature', 'bug', 'question', 'readiness')),
  ADD CONSTRAINT simulator_feedback_context_check CHECK (
    (attempt_id IS NULL OR type IN ('exam', 'bug', 'question'))
    AND (type = 'question') = (question_id IS NOT NULL)
    AND (type = 'question') = (question_position IS NOT NULL)
    AND (type <> 'question' OR (attempt_id IS NOT NULL AND question_position > 0))
    AND (type = 'readiness') = (readiness_report IS NOT NULL)
  ),
  ADD CONSTRAINT simulator_feedback_attempt_scope_fkey
    FOREIGN KEY (tenant, learner, attempt_id) REFERENCES simulator_attempt (tenant, learner, id),
  ADD CONSTRAINT simulator_feedback_readiness_scope_fkey
    FOREIGN KEY (tenant, learner, readiness_report)
    REFERENCES simulator_readiness_report (tenant, learner, source_attempt);

COMMIT;
