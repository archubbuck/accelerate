import { RequestError } from './attempts.mjs';
import { hasLearnerAccess, readLearnerAccess } from './learner-access.mjs';
import { identityRecords, recordUserAction } from './user-management.mjs';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const maxTenantSeats = 250;

export function tenantPrice() {
  const price = process.env.EXAM_STRIPE_TENANT_PRICE;
  return /^price_[a-zA-Z0-9]+$/.test(price ?? '') && price !== process.env.EXAM_STRIPE_PRICE ? price : null;
}

export function tenantCheckoutEnabled(live) {
  return Boolean(tenantPrice()) && process.env.EXAM_STRIPE_TENANT_CHECKOUT_ENABLED === '1'
    && (!live || process.env.EXAM_STRIPE_TENANT_LIVE_CHECKOUT_ENABLED === '1');
}

export const lockTenantBilling = (client, tenant, live) =>
  client.query("SELECT pg_advisory_xact_lock(hashtextextended('exam-tenant-billing:' || $1 || ':' || $2, 0))", [tenant, String(live)]);

export async function tenantSubscription(client, live) {
  const { rows: [row] } = await client.query('SELECT * FROM simulator_tenant_subscription WHERE live_mode = $1', [live]);
  return row;
}

export async function licensedThrough(client, live, learner) {
  if (!tenantPrice()) return null;
  const { rows: [row] } = await client.query(`
    SELECT p.paid_through
    FROM simulator_tenant_seat s JOIN simulator_tenant_subscription p USING (tenant, live_mode)
    WHERE s.live_mode = $1 AND s.learner::text = COALESCE($2, current_setting('exam.learner', true))
      AND s.slot <= p.quantity AND p.paid_through > clock_timestamp()
  `, [live, learner ?? null]);
  return row?.paid_through ?? null;
}

export async function tenantLicenses(client, live, clerk) {
  const account = await tenantSubscription(client, live);
  const { rows } = account ? await client.query(`
    SELECT learner AS id, slot, assigned_at AS "assignedAt",
      COALESCE(a.name, i.name) AS name, i.email, p.subject
    FROM simulator_tenant_seat s
    LEFT JOIN simulator_learner_invitation i USING (tenant, learner)
    LEFT JOIN simulator_learner_access a USING (tenant, learner)
    LEFT JOIN simulator_production_access p ON (p.tenant, p.learner_id) = (s.tenant, s.learner)
    WHERE s.live_mode = $1 ORDER BY slot
  `, [live]) : { rows: [] };
  const paid = account?.paid_through > new Date();
  const capacity = paid ? account.quantity : 0;
  const identities = await identityRecords(clerk, rows);
  return {
    seats: rows.map(({ subject, ...row }) => {
      const user = identities.get(subject);
      return {
        ...row, active: row.slot <= capacity,
        name: row.name || [user?.firstName, user?.lastName].filter(Boolean).join(' ') || null,
        email: user?.emailAddresses.find(address => address.id === user.primaryEmailAddressId)?.emailAddress ?? row.email
      };
    }),
    capacity, available: capacity - rows.filter(row => row.slot <= capacity).length,
    quantity: account?.quantity ?? 0, paidThrough: account?.paid_through ?? null,
    status: account?.status ?? null, canManageBilling: Boolean(account?.stripe_customer),
    cancelAtPeriodEnd: account?.cancel_at_period_end ?? false,
    maxQuantity: maxTenantSeats
  };
}

export async function changeSeat(client, tenant, actor, live, body) {
  const { learner, operation } = body;
  if (typeof learner !== 'string' || !uuid.test(learner) || !['assign', 'release'].includes(operation)) {
    throw new RequestError(400, 'Choose an eligible learner and seat action.');
  }
  await lockTenantBilling(client, tenant, live);
  if (operation === 'release') {
    const { rowCount } = await client.query(`
      DELETE FROM simulator_tenant_seat WHERE tenant = $1 AND live_mode = $2 AND learner = $3
    `, [tenant, live, learner]);
    if (rowCount) await recordUserAction(client, tenant, learner, actor, 'license-released');
    return { saved: true };
  }

  const { rowCount: enrolled } = await client.query(live
    ? 'SELECT 1 FROM simulator_production_access WHERE learner_id = $1 AND revoked_at IS NULL'
    : 'SELECT 1 FROM simulator_membership WHERE learner = $1', [learner]);
  if (!enrolled || !hasLearnerAccess(await readLearnerAccess(client, learner))) {
    throw new RequestError(404, 'Choose an active learner in this tenant.');
  }
  const { rows: [existing] } = await client.query(`
    SELECT slot FROM simulator_tenant_seat WHERE tenant = $1 AND live_mode = $2 AND learner = $3
  `, [tenant, live, learner]);
  const account = await tenantSubscription(client, live);
  if (!(account?.paid_through > new Date()) || !account.quantity) throw new RequestError(409, 'There are no paid licenses to assign.');
  if (existing?.slot <= account.quantity) return { saved: true };
  const { rows: [free] } = await client.query(`
    SELECT slot FROM generate_series(1, $3::integer) AS slots(slot)
    WHERE NOT EXISTS (SELECT 1 FROM simulator_tenant_seat s WHERE s.tenant = $1 AND s.live_mode = $2 AND s.slot = slots.slot)
    ORDER BY slot LIMIT 1
  `, [tenant, live, account.quantity]);
  if (!free) throw new RequestError(409, 'All paid licenses are assigned.');
  if (existing) await client.query('DELETE FROM simulator_tenant_seat WHERE tenant = $1 AND live_mode = $2 AND learner = $3',
    [tenant, live, learner]);
  await client.query('INSERT INTO simulator_tenant_seat (tenant, live_mode, learner, slot) VALUES ($1, $2, $3, $4)',
    [tenant, live, learner, free.slot]);
  await recordUserAction(client, tenant, learner, actor, 'license-assigned');
  return { saved: true };
}
