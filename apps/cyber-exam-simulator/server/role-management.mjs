import { randomUUID } from 'node:crypto';
import { RequestError } from './attempts.mjs';
import { scoped } from './database.mjs';
import { directory, recordUserAction } from './user-management.mjs';
import { staffPermissions } from './session.mjs';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const productionSupportPermissions = Object.freeze(['support.read', 'support.update']);
export function roleCatalog(production) {
  return [
    { id: 'administrator', name: 'Tenant administrator', permissions: staffPermissions.admin },
    { id: 'support', name: 'Support staff', permissions: production ? productionSupportPermissions : staffPermissions.support },
    { id: 'learner', name: 'No staff role', permissions: [] }
  ];
}

export async function previewRolePrincipal(tenant, learner) {
  if (!learner) return null;
  const { rows: [row] } = await scoped(tenant, learner, client => client.query(`
    SELECT support_staff_id, is_admin FROM simulator_production_access
    WHERE tenant = $1 AND subject = $2 AND learner_id = $3 AND NOT staff_disabled AND revoked_at IS NULL
  `, [tenant, `preview:${learner}`, learner]));
  return row?.support_staff_id ? { id: row.support_staff_id,
    permissions: row.is_admin ? staffPermissions.admin : staffPermissions.support } : null;
}

export async function readRoles(client, query, clerk) {
  const page = await directory(client, { ...query, status: 'all' }, clerk);
  const { rows: audit } = await client.query(`
    SELECT id::text, target, actor, changes, created_at AS "createdAt"
    FROM simulator_user_audit WHERE operation = 'role-changed' ORDER BY simulator_user_audit.id DESC LIMIT 50
  `);
  return { ...page, items: page.items.filter(user => !['invited', 'expired', 'cancelled', 'revoked'].includes(user.status)), catalog: roleCatalog(Boolean(clerk)), audit };
}

export async function changeRole(client, tenant, actor, body, { production, subject, clerk }) {
  const { id, role, expectedRole, reason = '' } = body;
  if (!uuid.test(id ?? '') || !['administrator', 'support', 'learner'].includes(role) ||
      !['administrator', 'support', 'learner'].includes(expectedRole) || typeof reason !== 'string' || reason.length > 500 || reason.includes('\0')) {
    throw new RequestError(400, 'Choose a user and role, and enter a reason of up to 500 characters.');
  }
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended('role-management:' || $1, 0))", [tenant]);
  // Recheck dynamic administrators after taking the tenant lock to prevent concurrent demotions authorizing writes.
  if (subject && !(await client.query(`SELECT 1 FROM simulator_production_access
    WHERE tenant = $1 AND subject = $2 AND support_staff_id = $3 AND is_admin AND NOT staff_disabled AND revoked_at IS NULL`,
    [tenant, subject, actor])).rowCount) throw new RequestError(403, 'Your administrator access has changed.');
  let { rows: [target] } = await client.query(`SELECT p.subject, p.learner_id, p.support_staff_id, p.is_admin, p.staff_disabled, p.revoked_at,
    a.state, a.access_through FROM simulator_production_access p
    LEFT JOIN simulator_learner_access a ON a.tenant = p.tenant AND a.learner = p.learner_id
    WHERE p.tenant = $1 AND COALESCE(p.learner_id, p.support_staff_id) = $2`, [tenant, id]);
  if (!target && !production) {
    const { rows: [member] } = await client.query(`SELECT m.learner, a.state, a.access_through FROM simulator_membership m
      LEFT JOIN simulator_learner_access a ON a.tenant = m.tenant AND a.learner = m.learner
      WHERE m.tenant = $1 AND m.learner = $2`, [tenant, id]);
    if (member) target = { ...member, subject: `preview:${id}`, learner_id: id, synthetic: true };
  }
  if (!target || target.revoked_at) throw new RequestError(404, 'User unavailable in this tenant.');
  if (role !== 'learner' && ((target.state && target.state !== 'active') ||
      (target.access_through && new Date(target.access_through).toISOString().slice(0,10) < new Date().toISOString().slice(0,10)))) {
    throw new RequestError(403, 'Staff roles can only be assigned to active users.');
  }
  if (target.support_staff_id === actor || target.subject === subject || id === actor) throw new RequestError(403, 'You cannot change your own role.');
  if (production && role !== 'learner') {
    const identity = await clerk.users.getUser(target.subject);
    if (identity.id !== target.subject || identity.banned || identity.locked) throw new RequestError(403, 'User account is unavailable.');
  }
  const before = target.is_admin ? 'administrator' : target.support_staff_id && !target.staff_disabled ? 'support' : 'learner';
  if (before !== expectedRole) throw new RequestError(409, 'The role changed. Refresh and try again.');
  if (before === role) return { saved: true };
  if (target.synthetic) await client.query('INSERT INTO simulator_production_access (tenant, subject, learner_id) VALUES ($1, $2, $3)', [tenant, target.subject, id]);
  const { rowCount } = await client.query(`UPDATE simulator_production_access
    SET support_staff_id = $3, is_admin = $4, staff_disabled = $5
    WHERE tenant = $1 AND subject = $2 AND revoked_at IS NULL`,
    [tenant, target.subject, target.support_staff_id ?? randomUUID(), role === 'administrator', role === 'learner']);
  if (rowCount !== 1) throw new RequestError(409, 'Role could not be updated. Refresh and try again.');
  await recordUserAction(client, tenant, id, actor, 'role-changed', { role: { before, after: role }, reason: reason.trim() });
  return { saved: true };
}
