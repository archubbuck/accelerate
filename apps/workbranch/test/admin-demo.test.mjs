import assert from 'node:assert/strict';
import test from 'node:test';
import { createAdminDemo } from '../src/admin-demo.ts';

const now = Date.parse('2026-12-04T21:00:00Z');
const signal = new AbortController().signal;

test('public administration seeds example roles and audit history', async () => {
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

test('added demo records survive reload and update permission decisions', async () => {
  const data = new Map();
  const storage = {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
  };
  const { addRecord } = createAdminDemo(now, storage);
  assert.equal(addRecord('roles', { key: 'owner', name: 'Duplicate' }).error, 'That role key already exists.');
  assert.equal(addRecord('roles', { key: 'qa', name: 'QA' }).notice, 'Record added.');
  assert.match(addRecord('permissions', { key: 'board.approve', label: 'Approve', role: 'missing' }).error, /available role/);
  assert.equal(addRecord('permissions', { key: 'board.approve', label: 'Approve', role: 'qa' }).notice, 'Record added.');
  assert.equal(addRecord('users', { key: 'analyst', name: 'Analyst', role: 'qa' }).notice, 'Record added.');
  assert.equal(addRecord('audit', { actor: 'analyst', action: 'board.approved', target: 'QA board' }).notice, 'Record added.');
  assert.equal(addRecord('logs', { level: 'info', service: 'workbranch', message: 'Approved board', requestId: 'qa-1' }).notice, 'Record added.');

  const { client } = createAdminDemo(now, storage);
  const access = await client.access.load(signal);
  assert.deepEqual(access.roles.find(role => role.id === 'qa')?.permissions, ['board.approve']);
  assert.deepEqual(access.users.find(user => user.id === 'analyst')?.roleIds, ['qa']);
  assert.equal((await client.access.inspect('analyst', 'board.approve', signal)).allowed, true);
  assert.equal((await client.audit(signal))[0].action, 'board.approved');
  assert.equal((await client.logs({ correlationId: 'qa-1' }, signal))[0].message, 'Approved board');
});

test('activity includes audit records and logs in newest-first order', async () => {
  const { activity, transport } = createAdminDemo(now);
  const entries = await activity(signal);
  assert.deepEqual(entries.map(entry => entry.kind), ['Log', 'Log', 'Log', 'Audit', 'Audit']);
  assert.deepEqual(entries.map(entry => entry.timestamp), entries.map(entry => entry.timestamp).sort().reverse());
  assert.equal(entries.find(entry => entry.kind === 'Audit').actor, 'demo-owner');
  assert.equal(entries[0].requestId, 'sample-storage');

  transport.write({ timestamp: new Date(now).toISOString(), level: 'info', service: 'workbranch', message: 'Work item updated' });
  assert.equal((await activity(signal))[0].message, 'Work item updated');
});
