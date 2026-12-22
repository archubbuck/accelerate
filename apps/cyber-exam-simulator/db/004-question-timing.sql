ALTER TABLE simulator_attempt
  ADD COLUMN question_timing_ms jsonb NOT NULL DEFAULT '{}'::jsonb
  CHECK (jsonb_typeof(question_timing_ms) = 'object');
