BEGIN;

CREATE TABLE simulator_tenant_subscription (
  tenant text NOT NULL,
  live_mode boolean NOT NULL,
  stripe_customer text NOT NULL UNIQUE,
  stripe_subscription text UNIQUE,
  status text,
  quantity integer NOT NULL DEFAULT 0 CHECK (quantity BETWEEN 0 AND 250),
  paid_through timestamptz,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  PRIMARY KEY (tenant, live_mode)
);

CREATE TABLE simulator_tenant_seat (
  tenant text NOT NULL,
  live_mode boolean NOT NULL,
  slot integer NOT NULL CHECK (slot BETWEEN 1 AND 250),
  learner uuid NOT NULL,
  assigned_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant, live_mode, slot),
  UNIQUE (tenant, live_mode, learner),
  FOREIGN KEY (tenant, live_mode) REFERENCES simulator_tenant_subscription (tenant, live_mode),
  FOREIGN KEY (tenant, learner) REFERENCES simulator_membership (tenant, learner)
);

ALTER TABLE simulator_tenant_subscription ENABLE ROW LEVEL SECURITY;
ALTER TABLE simulator_tenant_subscription FORCE ROW LEVEL SECURITY;
ALTER TABLE simulator_tenant_seat ENABLE ROW LEVEL SECURITY;
ALTER TABLE simulator_tenant_seat FORCE ROW LEVEL SECURITY;

CREATE POLICY simulator_tenant_seat_scope ON simulator_tenant_seat FOR SELECT TO exam_runtime USING (
  tenant = current_setting('exam.tenant', true)
  AND (learner::text = current_setting('exam.learner', true)
    OR NULLIF(current_setting('exam.tenant_billing', true), '') IS NOT NULL
    OR NULLIF(current_setting('exam.directory_admin', true), '') IS NOT NULL
    OR NULLIF(current_setting('exam.roster_admin', true), '') IS NOT NULL)
);
CREATE POLICY simulator_tenant_seat_assign ON simulator_tenant_seat FOR INSERT TO exam_runtime WITH CHECK (
  tenant = current_setting('exam.tenant', true)
  AND NULLIF(current_setting('exam.directory_admin', true), '') IS NOT NULL
);
CREATE POLICY simulator_tenant_seat_release ON simulator_tenant_seat FOR DELETE TO exam_runtime USING (
  tenant = current_setting('exam.tenant', true)
  AND NULLIF(current_setting('exam.directory_admin', true), '') IS NOT NULL
);

CREATE POLICY simulator_tenant_subscription_read ON simulator_tenant_subscription FOR SELECT TO exam_runtime USING (
  tenant = current_setting('exam.tenant', true)
  AND (NULLIF(current_setting('exam.tenant_billing', true), '') IS NOT NULL
    OR NULLIF(current_setting('exam.directory_admin', true), '') IS NOT NULL
    OR NULLIF(current_setting('exam.roster_admin', true), '') IS NOT NULL
    OR EXISTS (
      SELECT 1 FROM simulator_tenant_seat s WHERE (s.tenant, s.live_mode) =
        (simulator_tenant_subscription.tenant, simulator_tenant_subscription.live_mode)
        AND s.learner::text = current_setting('exam.learner', true)
    ))
);
CREATE POLICY simulator_tenant_subscription_sync ON simulator_tenant_subscription TO exam_runtime USING (
  tenant = current_setting('exam.tenant', true)
  AND NULLIF(current_setting('exam.tenant_billing', true), '') IS NOT NULL
) WITH CHECK (
  tenant = current_setting('exam.tenant', true)
  AND NULLIF(current_setting('exam.tenant_billing', true), '') IS NOT NULL
);

GRANT SELECT, INSERT ON simulator_tenant_subscription TO exam_runtime;
GRANT UPDATE (stripe_subscription, status, quantity, paid_through, cancel_at_period_end)
  ON simulator_tenant_subscription TO exam_runtime;
GRANT SELECT, INSERT, DELETE ON simulator_tenant_seat TO exam_runtime;

COMMIT;
