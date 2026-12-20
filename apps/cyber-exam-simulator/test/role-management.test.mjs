import assert from 'node:assert/strict';
import test from 'node:test';
import { changeRole, readRoles, roleCatalog } from '../server/role-management.mjs';
const actor = '11111111-1111-4111-8111-111111111111';
const id = '22222222-2222-4222-8222-222222222222';
const staff = '33333333-3333-4333-8333-333333333333';
const active = { subject: 'user_target', learner_id: id, support_staff_id: staff, is_admin: false, staff_disabled: false };
const input = { id, role: 'administrator', expectedRole: 'support', reason: 'Test role' };
function fixture(row = active, allowed = true) {
  const calls = [];
  const client = { async query(sql, params) {
    calls.push({ sql, params });
    if (sql.includes('SELECT 1 FROM simulator_production_access')) return { rowCount: Number(allowed) };
    if (sql.includes('SELECT p.subject')) return { rows: row ? [row] : [] };
    return { rows: [], rowCount: 1 };
  } };
  const clerk = { users: { getUser: async subject => ({ id: subject }) } };
  return { client, calls, options: { production: true, subject: 'user_actor', clerk } };
}
test('role catalog reflects actual permissions and only administrator manages roles', () => {
  for (const production of [true, false]) {
    const [admin, support, learner] = roleCatalog(production);
    assert.ok(admin.permissions.includes('admin.roles.manage'));
    assert.ok(!support.permissions.includes('admin.roles.manage'));
    assert.deepEqual(learner.permissions, []);
  }
});
test('role changes update the existing tenant grant and append audit in the same transaction', async () => {
  const { client, calls, options } = fixture();
  await changeRole(client, 'trial-lab', actor, input, options);
  const update = calls.find(c => c.sql.includes('UPDATE simulator_production_access'));
  assert.deepEqual(update.params, ['trial-lab', 'user_target', staff, true, false]);
  const audit = calls.find(c => c.sql.includes('INSERT INTO simulator_user_audit'));
  assert.deepEqual(JSON.parse(audit.params[4]), { role: { before: 'support', after: 'administrator' }, reason: 'Test role' });
});
test('revocation keeps staff ID and learner access, even for a suspended learner', async () => {
  const { client, calls, options } = fixture({ ...active, state: 'suspended' });
  await changeRole(client, 'trial-lab', actor, { ...input, role: 'learner' }, options);
  assert.deepEqual(calls.find(c => c.sql.includes('UPDATE simulator_production_access')).params, ['trial-lab', 'user_target', staff, false, true]);
});
test('rejects cross-tenant/missing users, stale roles, self-edit and demoted actors', async () => {
  for (const [row, allowed, body, status] of [[null,true,input,404], [active,true,{ ...input, expectedRole: 'learner' },409],
    [{ ...active, support_staff_id: actor },true,input,403], [active,false,input,403]]) {
    const { client, calls, options } = fixture(row, allowed);
    await assert.rejects(changeRole(client, 'trial-lab', actor, body, options), { status });
    assert.ok(!calls.some(c => c.sql.includes('UPDATE simulator_production_access')));
  }
});


test('audit entries sort by the numeric database id, not its serialized text alias', async () => {
  const queries = [];
  const client = { async query(sql) { queries.push(sql); return { rows: [] }; } };
  await readRoles(client, {}, undefined);
  assert.match(queries.find(sql => sql.includes('FROM simulator_user_audit')), /ORDER BY simulator_user_audit\.id DESC/);
});
