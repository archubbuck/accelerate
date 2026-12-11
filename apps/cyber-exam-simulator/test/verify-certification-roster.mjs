import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

assert.ok(process.env.PREVIEW_ORIGIN, 'Set PREVIEW_ORIGIN to the deployment origin.');
const origin = new URL(process.env.PREVIEW_ORIGIN).origin;
const access = process.env.PREVIEW_ACCESS_COOKIE;
const tenants = [
  ['trial-lab', process.env.EXAM_ADMIN_TEST_TRIAL_TOKEN, process.env.EXAM_SUPPORT_TEST_TRIAL_TOKEN],
  ['basic-lab', process.env.EXAM_ADMIN_TEST_BASIC_TOKEN, process.env.EXAM_SUPPORT_TEST_BASIC_TOKEN]
];
assert.ok(tenants.every(([, admin, support]) => admin && support), 'Configure staff verification tokens for both tenants.');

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
    assert.equal(response.status, status, `${target} ${action}`);
    assert.match(response.headers.get('cache-control') ?? '', /no-store/);
    const session = response.headers.getSetCookie().find(value => /^(exam_|support_staff_)/.test(value));
    if (session) cookie = session.split(';')[0];
    return response.json();
  };
}

const headers = access ? { cookie: access } : {};
const health = await fetch(`${origin}/api/health`, { headers, redirect: 'manual' });
assert.equal(health.status, 200, 'Preview health');
const cases = [];
for (const [tenant, adminToken, supportToken] of tenants) {
  const shell = await fetch(`${origin}/t/${tenant}/admin/certification-access`, { headers, redirect: 'manual' });
  assert.equal(shell.status, 200);
  assert.match(await shell.text(), /<exam-root/);
  const admin = client(tenant);
  const support = client(tenant);
  const learner = client(tenant);
  const foreignTenant = tenants.find(([name]) => name !== tenant)[0];
  const roster = (track, search) => `certification-roster?${new URLSearchParams({ track, search })}`;
  const query = roster('isc2-cc', '');
  await admin(query, { status: 401 });
  await support('support-staff-session', { body: { token: supportToken } });
  await support(query, { status: 403 });
  await admin('support-staff-session', { body: { token: adminToken } });
  await admin(query, { target: foreignTenant, status: 401 });
  await admin(roster('missing-certification', ''), { status: 404 });
  await admin(query, { body: {}, status: 405 });

  const id = randomUUID();
  const email = `roster-${id}@example.test`;
  const pending = `pending-${id}@example.test`;
  await admin('admin-users', { body: { name: 'Pending roster fixture', email: pending } });
  const invite = await admin('admin-users', { body: { name: 'Enrolled roster fixture', email } });
  assert.deepEqual((await admin(roster('isc2-cc', id))).items, []);
  await learner('accept-invitation', { body: { token: invite.token } });
  await learner(query, { status: 401 });
  const catalog = await learner('catalog');
  assert.ok(catalog.signedIn);
  for (const track of catalog.tracks) {
    const { items } = await admin(roster(track.id, id));
    assert.equal(items.length, 1);
    assert.equal(items[0].email, email);
    assert.equal(items[0].name, 'Enrolled roster fixture');
    assert.equal(items[0].exam, track.exam, track.id);
    assert.equal(items[0].study, track.study, track.id);
    assert.deepEqual(items[0].subscription, track.subscription ? {
      exam: track.subscription.exam && !track.subscription.locked,
      study: track.subscription.study && !track.subscription.locked
    } : undefined, track.id);
    assert.deepEqual(Object.keys(items[0]).sort(),
      ['email', 'exam', 'id', 'name', 'study', ...(track.subscription ? ['subscription'] : [])]);
  }
  const network = (await admin(roster('comptia-network', email))).items[0];
  assert.equal(network.exam, false);
  assert.equal(network.study, tenant === 'basic-lab');
  cases.push({ tenant, admin, email, roster });
}
for (const { tenant, admin, roster } of cases) {
  const other = cases.find(item => item.tenant !== tenant);
  assert.deepEqual((await admin(roster('isc2-cc', other.email))).items, []);
}
console.log('Certification access matches learner catalog, excludes pending invitations, and stays tenant-scoped.');
