import assert from 'node:assert/strict';
import test from 'node:test';
import { createAdminDemo } from '../src/admin-demo.ts';

const now = Date.parse('2026-12-04T21:00:00Z');
const signal = new AbortController().signal;

test('public administration exposes read-only example roles and audit history', async () => {
  const { client } = createAdminDemo(now);
  assert.equal(client.access.apply, undefined);
  const snapshot = await client.access.load(signal);
  assert.deepEqual(snapshot.users.map(user => user.id), ['demo-owner', 'demo-reviewer']);
  assert.equal((await client.access.inspect('demo-owner', 'administration.manage', signal)).allowed, true);
  assert.equal((await client.access.inspect('demo-reviewer', 'administration.manage', signal)).allowed, false);
  assert.ok((await client.audit(signal)).every(event => event.actor === 'demo-owner'));
});

test('logs filter examples and retain only bounded events from the current instance', async () => {
  const { client, transport } = createAdminDemo(now);
  const entry = {
    timestamp: new Date(now).toISOString(), level: 'info', service: 'workbranch',
    message: 'Work item created', context: { requestId: 'private-context' },
  };
  for (let index = 0; index < 102; index++) transport.write(entry);
  assert.equal((await client.logs({}, signal)).length, 100);
  assert.equal((await client.logs({ correlationId: 'private-context' }, signal)).length, 0);
  const other = createAdminDemo(now).client;
  assert.equal((await other.logs({ level: 'warn', correlationId: 'sample-storage' }, signal)).length, 1);
  assert.equal((await other.logs({ since: new Date(now).toISOString() }, signal)).length, 0);
});
