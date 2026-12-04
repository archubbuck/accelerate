import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { issueApiKey } from '@accelerate/identity/api-keys';
import { createAdminHandler } from '../server/admin-handler.ts';
import { ownerRole, permissions } from '../server/admin-policy.ts';

const postgres = new PGlite();
const pool = {
  async query(sql, params) {
    const result = await postgres.query(sql, params);
    return { ...result, rowCount: result.affectedRows ?? result.rows.length };
  },
  async connect() {
    return { query: pool.query, release() {} };
  },
};
const handle = createAdminHandler(pool);
const tokens = {};

async function issue(id, expiresAt = new Date(Date.now() + 60000)) {
  const { token, record } = issueApiKey(id, new Date(expiresAt.getTime() - 60000), expiresAt);
  await pool.query('INSERT INTO workbranch_admin_keys VALUES ($1,$2,$3,$4,$5,$6,NULL)',
    [record.id, record.prefix, record.hash, record.subjectId, record.createdAt, record.expiresAt]);
  return token;
}

function request(actor, action, body, query = '') {
  const headers = actor ? { Authorization: 'Bearer ' + (tokens[actor] ?? actor) } : {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  return handle(new Request('http://workbranch.test/api/workbranch-admin?action=' + action + query, {
    method: body === undefined ? 'GET' : 'POST',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  }));
}

before(async () => {
  await postgres.exec(await readFile(new URL('../sql/workbranch-admin.sql', import.meta.url), 'utf8'));
  await postgres.exec(await readFile(new URL('../sql/workbranch-admin.sql', import.meta.url), 'utf8'));
  await pool.query("INSERT INTO workbranch_admin_users(id,name) VALUES ('owner','Owner'), ('reviewer','Reviewer'), ('revoked','Revoked')");
  await pool.query('INSERT INTO authorization_roles(id,role_key,name) VALUES($1,$1,$2)', [ownerRole, 'Owner']);
  await pool.query('INSERT INTO authorization_role_permissions SELECT $1,unnest($2::text[])', [ownerRole, permissions.keys]);
  await pool.query("INSERT INTO authorization_user_roles(user_id,role_id) VALUES('owner',$1)", [ownerRole]);
  tokens.owner = await issue('owner');
  tokens.reviewer = await issue('reviewer');
  tokens.revoked = await issue('revoked');
  tokens.expired = await issue('reviewer', new Date(Date.now() - 60000));
  await pool.query("UPDATE workbranch_admin_keys SET revoked_at=now() WHERE subject_id='revoked'");
});

after(() => postgres.close());

test('API denies anonymous, unknown, expired, and revoked credentials without exposing logs', async () => {
  for (const actor of [null, 'invalid', 'revoked', 'expired']) {
    const result = await request(actor, 'logs');
    assert.equal(result.status, 401);
    assert.equal(result.headers.get('cache-control'), 'no-store');
  }
  assert.equal((await request('reviewer', 'access')).status, 403);
  assert.equal((await request('reviewer', 'logs')).status, 403);
  assert.equal((await request('reviewer', 'audit')).status, 403);
  assert.equal((await request('reviewer', 'event', { message: 'Work item updated' })).status, 403);
});

test('role changes persist, permission inspection uses the same policy, and only approved accounts can read the audit', async () => {
  const session = await request('owner', 'session');
  assert.deepEqual((await session.json()).permissions, permissions.keys);
  assert.equal((await request('owner', 'access', { type: 'create-role', key: 'operator', name: 'Operator' })).status, 204);

  const snapshot = await (await request('owner', 'access')).json();
  const roleId = snapshot.roles.find(role => role.name === 'Operator').id;
  assert.equal(snapshot.roles.find(role => role.id === ownerRole).managed, false);
  for (const key of ['administration.read', 'administration.audit', 'logging.read']) {
    assert.equal((await request('owner', 'access', { type: 'permission', roleId, permission: key, granted: true })).status, 204);
  }
  assert.equal((await request('owner', 'access', { type: 'assignment', roleId, userId: 'reviewer', assigned: true })).status, 204);
  const decision = await (await request('reviewer', 'inspect', { userId: 'reviewer', permission: 'logging.read' })).json();
  assert.deepEqual(decision, { allowed: true, reason: 'GRANTED', permission: 'logging.read', matchedRoles: ['operator'] });
  assert.equal((await request('reviewer', 'access', { type: 'role-status', roleId, active: false })).status, 403);
  assert.equal((await request('owner', 'access', { type: 'role-status', roleId: ownerRole, active: false })).status, 403);
  const audit = await (await request('reviewer', 'audit')).json();
  assert.ok(audit.some(event => event.action === 'role.assign' && event.target === 'reviewer' && event.actor === 'owner'));
  assert.ok(audit.some(event => event.action === 'permission.grant' && event.target === roleId));
  assert.equal((await request('owner', 'access', { type: 'role-status', roleId, active: false })).status, 204);
  assert.equal((await request('reviewer', 'audit')).status, 403);
  assert.equal((await request('owner', 'access', { type: 'role-status', roleId, active: true })).status, 204);
});

test('persisted events can be filtered by request ID, severity, and time', async () => {
  const event = await request('owner', 'event', { message: 'Board storage unavailable', title: 'do not store this' });
  assert.equal(event.status, 204);
  const requestId = event.headers.get('x-request-id');
  const logs = await (await request('owner', 'logs', undefined, '&level=warn&correlationId=' + requestId)).json();
  assert.equal(logs.length, 1);
  assert.equal(logs[0].message, 'Board storage unavailable');
  assert.equal(logs[0].requestId, requestId);
  assert.equal(logs[0].service, 'workbranch');
  assert.ok(!JSON.stringify(logs).includes('do not store this'));
  assert.deepEqual(await (await request('owner', 'logs', undefined, '&since=2999-12-01T00:00:00Z')).json(), []);
  assert.equal((await request('owner', 'logs', undefined, '&level=invalid')).status, 400);
  assert.equal((await request('owner', 'event', { message: 'arbitrary message' })).status, 400);
  assert.equal((await request('owner', 'event', { message: 'Work item removed', extra: 'x'.repeat(5000) })).status, 400);
});
