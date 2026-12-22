import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { database } from '../server/database.mjs';
import { productionPrincipal, resolveVerifiedLearnerEmail } from '../server/production-identity.mjs';

assert.ok(process.env.EXAM_VERIFY_OWNER_DATABASE_URL, 'Use a disposable test database and supply its schema owner URL.');
const owner = new pg.Client({ connectionString: process.env.EXAM_VERIFY_OWNER_DATABASE_URL });
const subject = 'user_' + randomUUID();
const staffSubject = 'user_' + randomUUID();
const learner = randomUUID();
const unrelatedLearner = randomUUID();
const staff = randomUUID();
const origin = 'https://exam.example.com';
const config = { origin, issuer: 'https://clerk.example.com', secretKey: 'fixture' };
const verify = sub => async () => ({ iss: config.issuer, azp: origin, sid: 'sess_fixture', sub });
const headers = { authorization: 'Bearer fixture' };
const principal = (tenant, sub) => productionPrincipal(headers, tenant, config, verify(sub));
let currentEmailId = 'verified';
let profileReads = 0;
const clerk = { users: { getUser: async id => {
  assert.equal(id, subject);
  profileReads++;
  return {
    id, primaryEmailAddressId: currentEmailId, emailAddresses: [
      { id: 'verified', emailAddress: 'fixture@example.invalid', verification: { status: 'verified' } },
      { id: 'unverified', emailAddress: 'changed@example.invalid', verification: { status: 'unverified' } }
    ]
  };
} } };

await owner.connect();
try {
  await owner.query('BEGIN');
  for (const [tenant, id] of [['trial-lab', learner], ['basic-lab', unrelatedLearner]]) {
    await owner.query("SELECT set_config('exam.tenant',$1,true), set_config('exam.learner',$2,true)", [tenant, id]);
    await owner.query('INSERT INTO simulator_membership (tenant, learner) VALUES ($1, $2)', [tenant, id]);
  }
  await owner.query(`INSERT INTO simulator_production_access (tenant, subject, learner_id, support_staff_id)
    VALUES ('trial-lab', $1, $2, NULL), ('basic-lab', $3, $4, $5)`, [subject, learner, staffSubject, unrelatedLearner, staff]);
  await owner.query('COMMIT');

  assert.deepEqual(await principal('trial-lab', subject), { learner, staff: null });
  assert.deepEqual(await principal('basic-lab', subject), { learner: null, staff: null });
  assert.deepEqual(await principal('basic-lab', staffSubject), { learner: unrelatedLearner, staff });
  assert.deepEqual(await principal('trial-lab', staffSubject), { learner: null, staff: null });

  assert.equal(await resolveVerifiedLearnerEmail('trial-lab', learner, config, clerk), 'fixture@example.invalid');
  assert.equal(await resolveVerifiedLearnerEmail('basic-lab', learner, config, clerk), null);
  assert.equal(profileReads, 1);
  currentEmailId = 'unverified';
  assert.equal(await resolveVerifiedLearnerEmail('trial-lab', learner, config, clerk), null);
  await owner.query('UPDATE simulator_production_access SET revoked_at=now() WHERE subject=$1', [subject]);
  assert.deepEqual(await principal('trial-lab', subject), { learner: null, staff: null });
  assert.equal(await resolveVerifiedLearnerEmail('trial-lab', learner, config, clerk), null);
  assert.equal(profileReads, 2);
  console.log('Verified production role grants, tenant isolation, revocation, and current verified email with PostgreSQL RLS.');
} finally {
  await owner.end();
  await database().end();
}
