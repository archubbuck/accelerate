BEGIN;

ALTER TABLE simulator_billing
  DROP CONSTRAINT simulator_billing_pkey,
  ADD PRIMARY KEY (tenant, learner, live_mode);

COMMIT;
