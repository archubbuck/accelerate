import assert from 'node:assert/strict';
import test from 'node:test';
import { userProfile } from '../server/user-profile.mjs';

const user = {
  id: 'user_fixture', firstName: 'Sample', lastName: 'Learner', primaryEmailAddressId: 'email_fixture',
  emailAddresses: [{ id: 'email_fixture', emailAddress: 'learner@example.com', verification: { status: 'verified' } }],
  privateMetadata: { examSimulatorProfile: { marketingOptOut: true }, unrelated: { hidden: true } }
};

test('profile writes merge only the caller’s allowlisted fields', async t => {
  const getUser = t.mock.fn(async () => user);
  const updateUserMetadata = t.mock.fn(async (_, { privateMetadata }) => ({
    ...user, privateMetadata: { examSimulatorProfile: { ...user.privateMetadata.examSimulatorProfile, ...privateMetadata.examSimulatorProfile } }
  }));
  const clerk = { users: { getUser, updateUserMetadata } };
  const fields = { name: ' Sample Learner ', phone: '+1 555 555 0100', militaryStatus: '', city: 'Houston', state: 'TX', postalCode: '77001' };
  const profile = await userProfile(clerk, user.id, { operation: 'details', ...fields, subject: 'user_other', isAdmin: true });
  assert.equal(profile.name, 'Sample Learner');
  assert.equal(profile.email, 'learner@example.com');
  assert.equal(profile.marketingOptOut, true);
  assert.equal('privateMetadata' in profile, false);
  assert.deepEqual(updateUserMetadata.mock.calls[0].arguments, [
    user.id, { privateMetadata: { examSimulatorProfile: { ...fields, name: 'Sample Learner' } } }
  ]);
  await userProfile(clerk, user.id, { operation: 'preferences', marketingOptOut: false, name: 'Ignored' });
  assert.deepEqual(updateUserMetadata.mock.calls[1].arguments, [
    user.id, { privateMetadata: { examSimulatorProfile: { marketingOptOut: false } } }
  ]);
  await assert.rejects(userProfile(clerk, user.id, { operation: 'details', ...fields, militaryStatus: 'invalid' }), { status: 400 });
  await assert.rejects(userProfile(clerk, 'user_other', { operation: 'preferences', marketingOptOut: true }), { status: 403 });
  assert.equal(updateUserMetadata.mock.callCount(), 2);
});
