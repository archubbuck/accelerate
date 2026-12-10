import assert from 'node:assert/strict';

assert.ok(process.env.PREVIEW_ORIGIN, 'Set PREVIEW_ORIGIN to the Preview deployment origin.');
const origin = new URL(process.env.PREVIEW_ORIGIN).origin;
const access = process.env.PREVIEW_ACCESS_COOKIE;

async function request(path, { status = 200, cookie, body } = {}) {
  const cookies = [access, cookie].filter(Boolean).join('; ');
  const response = await fetch(new URL(path, origin), {
    redirect: 'manual',
    headers: {
      ...(cookies && { cookie: cookies }),
      ...(body && { 'Content-Type': 'application/json', Origin: origin })
    },
    ...(body && { method: 'POST', body: JSON.stringify(body) })
  });
  assert.equal(response.status, status, path);
  return response;
}

async function json(path, options) {
  const response = await request(path, options);
  assert.match(response.headers.get('content-type') ?? '', /^application\/json/, path);
  return response.json();
}

const home = await (await request('/')).text();
const script = home.match(/src="(main-[^"]+\.js)"/)?.[1];
assert.ok(script, 'Angular browser bundle exists');
const asset = await request('/' + script);
assert.match(asset.headers.get('content-type') ?? '', /javascript/);
await asset.body.cancel();
assert.deepEqual(await json('/api/health'), { status: 'ok' });
assert.deepEqual(await json('/api/smoke-unknown', { status: 404 }), { error: 'Endpoint unavailable.' });

async function openTenant(slug, name, count) {
  const api = `/api/v1/tenants/${slug}`;
  for (const section of ['', '/exam-history', '/progress', '/readiness', '/support']) {
    const path = `/t/${slug}${section}`;
    const shell = await request(path);
    assert.match(shell.headers.get('content-type') ?? '', /^text\/html/, path);
    assert.match(await shell.text(), /<exam-root>/, path);
  }
  const catalog = await json(`${api}/catalog`);
  assert.equal(catalog.name, name);
  assert.equal(catalog.policy.examCount, count);
  assert.equal(catalog.signedIn, false);
  await json(`${api}/history`, { status: 401 });

  const session = await request(`${api}/session`, { body: {} });
  assert.deepEqual(await session.json(), { signedIn: true });
  const sessionCookie = session.headers.getSetCookie().find(value => value.startsWith('exam_'));
  assert.ok(sessionCookie, 'Tenant session cookie was issued');
  const cookie = sessionCookie.split(';')[0];
  assert.equal((await json(`${api}/catalog`, { cookie })).signedIn, true);
  assert.deepEqual(await json(`${api}/history`, { cookie }), []);
  const attempt = await json(`${api}/start`, { cookie, body: { mode: 'exam' } });
  assert.equal(attempt.count, count);
  return { api, cookie, attempt };
}

const trial = await openTenant('trial-lab', 'Fieldstone Training', 10);
const basic = await openTenant('basic-lab', 'Northline Security', 100);

for (const [owner, other] of [[trial, basic], [basic, trial]]) {
  const { api, cookie, attempt } = owner;
  await json(`${api}/history`, { cookie: other.cookie, status: 401 });
  await json(`${api}/attempt?id=${other.attempt.id}`, { cookie, status: 404 });
  await json(`${api}/attempt`, {
    cookie,
    body: { id: other.attempt.id, revision: other.attempt.revision, operation: 'flag' },
    status: 404
  });
  assert.deepEqual((await json(`${api}/history`, { cookie })).map(item => item.id), [attempt.id]);
  assert.deepEqual(await json(`${api}/attempt?id=${attempt.id}`, { cookie }), attempt);
}

for (const { api, cookie, attempt } of [trial, basic]) {
  const abandoned = await json(`${api}/attempt`, {
    cookie,
    body: { id: attempt.id, revision: attempt.revision, operation: 'abandon' }
  });
  assert.equal(abandoned.status, 'abandoned');
}

console.log('Verified tenant deep links, Angular asset, JSON API routing, and authenticated tenant isolation.');
