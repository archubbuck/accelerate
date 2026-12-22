import assert from 'node:assert/strict';
import test from 'node:test';
import { directory } from '../server/user-management.mjs';

const id = '11111111-1111-4111-8111-111111111111';
const learner = { group_order: 1, id, subject: null, name: 'Sample Learner', email: 'sample@example.test',
  state: 'active', membership: 'default', accessThrough: null, role: 'learner', enrolled: true, revoked: false };
const invitation = { ...learner, id: '22222222-2222-4222-8222-222222222222', group_order: 0,
  name: 'Sample Invite', status: 'invited', enrolled: false };

test('activity search applies the people-only directory predicate without changing normal user management', async () => {
  const client = { query: async (sql, params) => {
    assert.match(sql, /NOT \$3::boolean OR group_order = 1/);
    assert.equal(params.length, 3);
    return { rows: params[2] ? [learner] : [invitation, learner] };
  } };
  const users = await directory(client, { search: 'sample' }, undefined, { peopleOnly: true });
  assert.deepEqual(users.items.map(user => user.id), [id]);
  assert.equal(users.before, null);
  const all = await directory(client, { search: 'sample' }, undefined);
  assert.deepEqual(all.items.map(user => user.id), [invitation.id, id]);
  for (const search of ['SAMPLE LEARNER', 'Sample@example.test', id]) {
    assert.equal((await directory(client, { search }, undefined, { peopleOnly: true })).items[0].id, id);
  }
  assert.deepEqual((await directory(client, { search: 'other' }, undefined, { peopleOnly: true })).items, []);
  await assert.rejects(directory(client, { search: 'x'.repeat(255) }, undefined, { peopleOnly: true }), { status: 400 });
});
