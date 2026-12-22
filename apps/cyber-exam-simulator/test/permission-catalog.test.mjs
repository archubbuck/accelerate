import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import handler from '../api/simulator.js';
import { permissionCatalog } from '../server/permission-catalog.mjs';
import { productionSupportPermissions, roleCatalog } from '../server/role-management.mjs';
import { newStaffSession, staffPermissions } from '../server/session.mjs';

test('catalog lists all effective staff grants exactly once, with descriptions and actual roles', () => {
  for (const production of [false, true]) {
    const data = permissionCatalog(production);
    const support = production ? productionSupportPermissions : staffPermissions.support;
    assert.deepEqual(data.roles, roleCatalog(production).filter(role => role.permissions.length).map(({id, name}) => ({id, name})));
    const keys = [...new Set([...staffPermissions.admin, ...support])].sort();
    assert.deepEqual(data.permissions.map(item => item.key), keys);
    for (const item of data.permissions) {
      assert.notEqual(item.name, item.key);
      assert.notEqual(item.description, 'Description not yet available.');
      assert.deepEqual(item.roles, [
        ...(staffPermissions.admin.includes(item.key) ? ['administrator'] : []),
        ...(support.includes(item.key) ? ['support'] : [])
      ]);
    }
  }
  assert.deepEqual(permissionCatalog(true).permissions.find(item => item.key === 'feedback.review').roles, ['administrator']);
  assert.deepEqual(permissionCatalog(false).permissions.find(item => item.key === 'feedback.review').roles, ['administrator', 'support']);
});

test('permission catalog endpoint denies anonymous, support and cross-tenant access, and rejects mutation', async t => {
  const previous = { ...process.env };
  t.after(() => { process.env = previous; });
  Object.assign(process.env, { VERCEL_ENV: 'preview', EXAM_PREVIEW_ENABLED: '1', EXAM_SESSION_SECRET: 'p'.repeat(32) });
  const tenants = ['trial-lab', 'basic-lab'];
  const tokens = Object.fromEntries(tenants.map(tenant => [tenant, {
    admin: randomBytes(32).toString('base64url'), support: randomBytes(32).toString('base64url')
  }]));
  process.env.EXAM_SUPPORT_STAFF_PREVIEW = JSON.stringify(Object.fromEntries(tenants.map(tenant => [tenant,
    Object.entries(tokens[tenant]).map(([role, token]) => ({ id: randomUUID(), role, tokenHash: createHash('sha256').update(token).digest('hex') }))
  ])));
  const cookie = (tenant, role) => newStaffSession(tenant, tokens[tenant][role], false).split(';')[0];
  async function request(tenant, cookie, method = 'GET') {
    const headers = { host: 'localhost', origin: 'http://localhost', 'content-type': 'application/json', cookie };
    const res = { statusCode: 200, headers: {}, setHeader(key, value) { this.headers[key] = value; },
      status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
    await handler({ method, query: { tenant, action: 'admin-permissions' }, headers }, res);
    assert.equal(res.headers['Cache-Control'], 'private, no-store');
    return res;
  }
  for (const tenant of tenants) {
    assert.equal((await request(tenant, undefined)).statusCode, 403);
    assert.equal((await request(tenant, cookie(tenant, 'support'))).statusCode, 403);
    const other = tenants.find(item => item !== tenant);
    assert.equal((await request(tenant, cookie(other, 'admin'))).statusCode, 403);
    const allowed = await request(tenant, cookie(tenant, 'admin'));
    assert.equal(allowed.statusCode, 200);
    assert.deepEqual(allowed.body, permissionCatalog(false));
    assert.equal((await request(tenant, cookie(tenant, 'admin'), 'POST')).statusCode, 405);
  }
});
