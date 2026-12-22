BEGIN;

ALTER TABLE simulator_feedback
  DROP CONSTRAINT simulator_feedback_type_check,
  DROP CONSTRAINT simulator_feedback_context_check,
  ADD COLUMN resource_id text,
  ADD COLUMN resource_title text,
  ADD COLUMN resource_url text,
  ADD COLUMN support_ticket uuid,
  ADD CONSTRAINT simulator_feedback_type_check
    CHECK (type IN ('platform', 'exam', 'feature', 'bug', 'question', 'readiness', 'resource', 'ticket')),
  ADD CONSTRAINT simulator_feedback_context_check CHECK (
    (attempt_id IS NULL OR type IN ('exam', 'bug', 'question', 'resource'))
    AND (type IN ('question', 'resource')) = (question_id IS NOT NULL)
    AND (type IN ('question', 'resource')) = (question_position IS NOT NULL)
    AND (type NOT IN ('question', 'resource') OR (attempt_id IS NOT NULL AND question_position > 0))
    AND (type = 'readiness') = (readiness_report IS NOT NULL)
    AND (type = 'ticket') = (support_ticket IS NOT NULL)
    AND num_nonnulls(resource_id, resource_title, resource_url) = CASE WHEN type = 'resource' THEN 3 ELSE 0 END
  ),
  ADD CONSTRAINT simulator_feedback_ticket_scope_fkey
    FOREIGN KEY (tenant, learner, support_ticket) REFERENCES simulator_support_ticket (tenant, learner, id);

COMMIT;
