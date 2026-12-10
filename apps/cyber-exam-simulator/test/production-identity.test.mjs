import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { test } from 'node:test';
import { verifyToken } from '@clerk/backend';
import { productionIdentityConfig, verifiedPrimaryEmail, verifiedProductionSubject } from '../server/production-identity.mjs';
import { deliverSupportMail, queueSupportMail } from '../server/support-mail.mjs';

const issuer = 'https://clerk.example.com';
const origin = 'https://exam.example.com';
const env = {
  VERCEL_ENV: 'production', EXAM_PRODUCTION_AUTH_ENABLED: '1',
  CLERK_PUBLISHABLE_KEY: 'pk_live_' + Buffer.from('clerk.example.com$').toString('base64'),
  CLERK_SECRET_KEY: 'sk_live_mock', EXAM_PRODUCTION_AUTH_ORIGIN: origin
};

test('production auth requires explicit live configuration and a canonical HTTPS origin', () => {
  assert.deepEqual(productionIdentityConfig(env), {
    issuer, origin, publishableKey: env.CLERK_PUBLISHABLE_KEY, secretKey: env.CLERK_SECRET_KEY
  });
  for (const invalid of [{ VERCEL_ENV: 'preview' }, { EXAM_PRODUCTION_AUTH_ENABLED: '0' },
    { CLERK_SECRET_KEY: 'sk_test_example' }, { CLERK_PUBLISHABLE_KEY: 'pk_test_example' },
    { EXAM_PRODUCTION_AUTH_ORIGIN: origin + '/path' }, { EXAM_PRODUCTION_AUTH_ORIGIN: 'http://exam.example.com' }]) {
    assert.equal(productionIdentityConfig({ ...env, ...invalid }), null);
  }
});

test('only valid first-party Clerk sessions resolve an identity', async () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwtKey = publicKey.export({ type: 'spki', format: 'pem' });
  const now = Math.floor(Date.now() / 1000);
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const token = (overrides = {}) => {
    const unsigned = encode({ alg: 'RS256', typ: 'JWT', kid: 'fixture-key', cat: 'cl_B7d4PD111AAA' }) + '.' + encode({
      iss: issuer, azp: origin, sid: 'sess_test', sub: 'user_example', iat: now, nbf: now - 1, exp: now + 60,
      ...overrides
    });
    return unsigned + '.' + sign('RSA-SHA256', Buffer.from(unsigned), privateKey).toString('base64url');
  };
  const config = productionIdentityConfig(env);
  const verify = (value, { authorizedParties }) => verifyToken(value, { jwtKey, authorizedParties });
  assert.equal(await verifiedProductionSubject({ cookie: '__session=' + token() }, config, verify), 'user_example');
  assert.equal(await verifiedProductionSubject({ authorization: 'Bearer ' + token() }, config, verify), 'user_example');
  for (const invalid of [{ iss: 'https://other.example.com' }, { azp: 'https://other.example.com' },
    { sts: 'pending' }, { act: { sub: 'user_staff' } }, { exp: now - 60 }, { sid: null }]) {
    assert.equal(await verifiedProductionSubject({ authorization: 'Bearer ' + token(invalid) }, config, verify), null);
  }
  assert.equal(await verifiedProductionSubject({ cookie: 'exam_trial_lab=synthetic' }, config, verify), null);
  assert.equal(await verifiedProductionSubject({ authorization: 'Bearer invalid' }, config, verify), null);
});

test('only the current verified primary email is eligible', () => {
  const verified = { id: 'email_old', emailAddress: 'old@example.invalid', verification: { status: 'verified' } };
  const pending = { id: 'email_new', emailAddress: 'new@example.invalid', verification: { status: 'unverified' } };
  assert.equal(verifiedPrimaryEmail({ primaryEmailAddressId: verified.id, emailAddresses: [verified, pending] }), verified.emailAddress);
  assert.equal(verifiedPrimaryEmail({ primaryEmailAddressId: pending.id, emailAddresses: [verified, pending] }), null);
  assert.equal(verifiedPrimaryEmail({ primaryEmailAddressId: verified.id, emailAddresses: [verified], banned: true }), null);
  assert.equal(verifiedPrimaryEmail({ primaryEmailAddressId: null, emailAddresses: [verified] }), null);
});

test('production does not queue or deliver support email even in Resend mode', async t => {
  const previous = process.env.VERCEL_ENV;
  const mode = process.env.EXAM_SUPPORT_MAIL_MODE;
  t.after(() => {
    if (previous === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = previous;
    if (mode === undefined) delete process.env.EXAM_SUPPORT_MAIL_MODE;
    else process.env.EXAM_SUPPORT_MAIL_MODE = mode;
  });
  process.env.VERCEL_ENV = 'production';
  process.env.EXAM_SUPPORT_MAIL_MODE = 'resend';
  await queueSupportMail({ query: () => assert.fail('production outbox write') }, {}, 'new-ticket', 'id');
  assert.deepEqual(await deliverSupportMail('trial-lab', ''), { status: 'disabled' });
});
