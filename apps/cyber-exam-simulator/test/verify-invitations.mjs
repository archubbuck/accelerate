import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

assert.ok(process.env.PREVIEW_ORIGIN, 'Set PREVIEW_ORIGIN to the deployment origin.');
const origin = new URL(process.env.PREVIEW_ORIGIN).origin;
const access = process.env.PREVIEW_ACCESS_COOKIE;
const fixtures = [
  ['trial-lab', process.env.EXAM_ADMIN_TEST_TRIAL_TOKEN, process.env.EXAM_SUPPORT_TEST_TRIAL_TOKEN],
  ['basic-lab', process.env.EXAM_ADMIN_TEST_BASIC_TOKEN, process.env.EXAM_SUPPORT_TEST_BASIC_TOKEN]
];
assert.ok(fixtures.every(([,admin,support]) => admin && support), 'Configure staff test tokens for both tenants.');

function client(tenant) {
  let cookie;
  return async (action, { status = 200, body, target = tenant } = {}) => {
    const cookies = [access, cookie].filter(Boolean).join('; ');
    const response = await fetch(`${origin}/api/v1/tenants/${target}/${action}`, {
      redirect: 'manual',
      headers: {
        ...(cookies && { cookie: cookies }),
        ...(body && { Origin: origin, 'Content-Type': 'application/json' })
      },
      ...(body && { method: 'POST', body: JSON.stringify(body) })
    });
    if (status !== null) assert.equal(response.status, status, `${target} ${action}`);
    assert.match(response.headers.get('cache-control') ?? '', /no-store/);
    const session = response.headers.getSetCookie().find(value => /^(exam_|support_staff_)/.test(value));
    if (session) cookie = session.split(';')[0];
    return status === null ? response.status : response.json();
  };
}

const health = await fetch(`${origin}/api/health`, { headers: access ? { cookie: access } : {}, redirect: 'manual' });
assert.equal(health.status, 200);
const invitations = [];
for (const [tenant, adminToken, supportToken] of fixtures) {
  for (const route of ['admin/users', 'accept-invitation']) {
    const response = await fetch(`${origin}/t/${tenant}/${route}`, {
      headers: access ? { cookie: access } : {}, redirect: 'manual'
    });
    assert.equal(response.status, 200);
    assert.match(await response.text(), /<exam-root/);
  }
  const admin = client(tenant);
  const support = client(tenant);
  const learner = client(tenant);
  const other = fixtures.find(item => item[0] !== tenant)[0];
  const email = `learner-${randomUUID()}@example.test`;
  const draft = { name: 'Synthetic invited learner', email };
  await admin('admin-users', { status: 401 });
  await learner('session', { body: {} });
  await learner('admin-users', { status: 401 });
  await learner('admin-users', { body: draft, status: 401 });
  await support('support-staff-session', { body: { token: supportToken } });
  await support('admin-users', { status: 403 });
  await support('admin-users', { body: draft, status: 403 });
  await admin('support-staff-session', { body: { token: adminToken } });
  await admin('admin-users', { target: other, status: 401 });
  await admin('admin-users', { target: other, body: draft, status: 401 });
  await admin('admin-users', { body: { ...draft, email: 'invalid' }, status: 400 });

  const invitation = await admin('admin-users', { body: { ...draft, email: email.toUpperCase(), tenant: other } });
  assert.equal(invitation.email, email);
  assert.deepEqual(await admin('admin-users', { body: draft }), invitation);
  const search = `admin-users?search=${encodeURIComponent(email)}`;
  const pending = (await admin(search)).items;
  assert.equal(pending.length, 1);
  assert.equal(pending[0].status, 'invited');
  assert.deepEqual(Object.keys(pending[0]).sort(), ['email', 'expiresAt', 'id', 'name', 'status']);

  const acceptance = { token: invitation.token };
  await learner('accept-invitation', { body: acceptance, status: 409 });
  await client(other)('accept-invitation', { body: acceptance, status: 404 });
  const contenders = [client(tenant), client(tenant)];
  const outcomes = await Promise.all(contenders.map(claim => claim('accept-invitation', { body: acceptance, status: null })));
  assert.deepEqual(outcomes.slice().sort(), [200, 404]);
  const accepted = contenders[outcomes.indexOf(200)];
  assert.equal((await accepted('catalog')).signedIn, true);
  assert.equal((await accepted('catalog', { target: other })).signedIn, false);
  await accepted('admin-users', { status: 401 });
  await client(tenant)('accept-invitation', { body: acceptance, status: 404 });
  const active = (await admin(search)).items;
  assert.equal(active.length, 1);
  assert.equal(active[0].status, 'active');
  await admin('admin-users', { body: draft, status: 409 });
  invitations.push({ tenant, admin, search });
}
for (const { tenant, admin } of invitations) {
  const other = invitations.find(item => item.tenant !== tenant);
  assert.deepEqual((await admin(other.search)).items, []);
}
console.log('Tenant directory, invitation authorization, and one-time acceptance passed for both tenants.');
