import assert from 'node:assert/strict';
import { test } from 'node:test';
import Stripe from 'stripe';
import { billingAvailable, billingStatus, checkoutEnabled, hasPaidExamAccess, startBilling, verifyStripeEvent } from '../server/billing.mjs';
import { certificationRoster } from '../server/certification-roster.mjs';
import { subscriptionBank, sampleBank } from '../server/exam-content.mjs';
import { catalogFor, policyFor, tenants } from '../server/catalog.mjs';

test('Preview billing verifies the original webhook bytes and rejects live credentials', t => {
  t.mock.method(Date, 'now', () => 1_800_000_000_000);
  t.mock.property(process, 'env', {
    ...process.env, VERCEL_ENV: 'preview', STRIPE_SECRET_KEY: 'sk_test_fixture',
    EXAM_STRIPE_PRICE: 'price_fixture',
    EXAM_STRIPE_RETURN_ORIGIN: 'https://example.invalid', EXAM_STRIPE_WEBHOOK_SECRET: 'whsec_fixture'
  });
  assert.ok(subscriptionBank('comptia-cloud').length);
  assert.equal(billingAvailable(), true);
  const stripe = new Stripe('sk_test_fixture');
  const payload = '{"id":"evt_fixture", "type":"invoice.paid", "livemode":false}';
  const header = stripe.webhooks.generateTestHeaderString({
    payload, secret: process.env.EXAM_STRIPE_WEBHOOK_SECRET, timestamp: Date.now() / 1000
  });
  assert.equal(verifyStripeEvent(Buffer.from(payload), header).id, 'evt_fixture');
  assert.throws(() => verifyStripeEvent(Buffer.from(JSON.stringify(JSON.parse(payload))), header));
  process.env.STRIPE_SECRET_KEY = 'sk_live_fixture';
  assert.equal(billingAvailable(), false);
  process.env.VERCEL_ENV = 'production';
  assert.equal(subscriptionBank('comptia-cloud').length, 0);
  assert.equal(checkoutEnabled(), false);
});

test('pausing new checkout preserves the entitlement and provider capability', async t => {
  t.mock.property(process, 'env', {
    VERCEL_ENV: 'preview', STRIPE_SECRET_KEY: 'sk_test_fixture',
    EXAM_STRIPE_PRICE: 'price_fixture',
    EXAM_STRIPE_RETURN_ORIGIN: 'https://example.invalid', EXAM_STRIPE_WEBHOOK_SECRET: 'whsec_fixture'
  });
  const client = { query: async (_query, params) => {
    assert.deepEqual(params, [false]);
    return { rows: [{ stripe_subscription: 'sub_fixture', subscription_status: 'active',
      paid_through: new Date(Date.now() + 60_000), cancel_at_period_end: false }] };
  } };
  assert.deepEqual(await startBilling(null, 'trial-lab', 'fixture', 'billing-checkout'),
    { status: 503, error: 'New subscriptions are paused.' });
  const status = await billingStatus(client);
  assert.equal(status.available, true);
  assert.equal(status.canCheckout, false);
  assert.equal(status.canManage, true);
  assert.equal(status.hasPaidAccess, true);
  process.env.EXAM_STRIPE_CHECKOUT_ENABLED = '1';
  assert.equal(checkoutEnabled(), true);
});

test('free samples exclude protected Preview questions for both paid tracks', t => {
  t.mock.property(process, 'env', { VERCEL_ENV: 'preview' });
  const catalog = catalogFor(policyFor(tenants['trial-lab']));
  for (const id of ['comptia-cloud', 'comptia-security']) {
    const entry = catalog.find(track => track.id === id);
    assert.equal(entry.exam, true);
    assert.equal(entry.subscription.locked, true);
    assert.ok(subscriptionBank(id).length > 0);
    assert.ok(subscriptionBank(id).every(item => !sampleBank(id).some(free => free.id === item.id)));
  }
  assert.equal(catalog.find(track => track.id === 'isc2-cc').subscription, undefined);
  process.env.VERCEL_ENV = 'production';
  assert.equal(subscriptionBank('comptia-security').length, 0);
  assert.equal(catalogFor(policyFor(tenants['trial-lab'])).find(track => track.id === 'comptia-security').exam, true);
});

test('the roster reads active entitlements from the current Stripe mode only', async t => {
  t.mock.property(process, 'env', { VERCEL_ENV: 'preview' });
  const learner = '00000000-0000-4000-8000-000000000001';
  const client = { query: async (query, params) => {
    assert.match(query, /b.live_mode = \$8/);
    assert.match(query, /paid_through > clock_timestamp\(\)/);
    assert.equal(params[0], 'trial-lab');
    assert.equal(params[7], false);
    return { rows: [{ total: 1, allowed: 1, items: [
      {
        id: learner, name: null, email: null, entitled: true, paidThrough: '2027-01-01T12:00:00+00:00',
        enabled: true, examBlocked: false, studyBlocked: false, studyIncluded: true
      }
    ] }] };
  } };
  const { items } = await certificationRoster(client, 'trial-lab', policyFor(tenants['trial-lab']), { track: 'comptia-cloud' });
  assert.deepEqual(items[0].subscription, { exam: true, study: true });
  assert.equal(items[0].subscriptionExpiresAt, '2027-01-01T12:00:00+00:00');
});

test('production bank access fails closed for absent and expired canaries', async t => {
  const config = {
    tenant: 'basic-lab',
    learner: '00000000-0000-4000-8000-000000000001',
    customer: 'cus_exam_bank_canary_' + 'a'.repeat(32),
    expiresAt: new Date(Date.now() + 60_000).toISOString()
  };
  t.mock.property(process, 'env', { VERCEL_ENV: 'production' });
  const unavailable = { query: () => assert.fail('No grant lookup for a disabled canary') };
  assert.equal(await hasPaidExamAccess(unavailable), false);
  process.env.EXAM_PRODUCTION_BANK_CANARY = JSON.stringify({ ...config, expiresAt: '2000-01-01T00:00:00Z' });
  assert.equal(await hasPaidExamAccess(unavailable), false);
  process.env.EXAM_PRODUCTION_BANK_CANARY = JSON.stringify(config);
  const client = { query: async (sql, params) => {
    assert.deepEqual(params, [config.tenant, config.learner, config.customer, config.expiresAt]);
    assert.match(sql, /current_setting\('exam.learner', true\)/);
    return { rows: [{ active: true }] };
  } };
  assert.equal(await hasPaidExamAccess(client), true);
  assert.equal(checkoutEnabled(), false);
});

test('releasing production banks honors live entitlements independently of checkout', async t => {
  t.mock.property(process, 'env', {
    VERCEL_ENV: 'production', EXAM_PRODUCTION_SUBSCRIBER_BANKS_ENABLED: '1',
    EXAM_STRIPE_CHECKOUT_ENABLED: '0', EXAM_STRIPE_LIVE_CHECKOUT_ENABLED: '0'
  });
  const client = active => ({ query: async (sql, args) => {
    assert.match(sql, /WHERE live_mode = \$1/);
    assert.deepEqual(args, [true]);
    return { rows: active ? [{ active: true }] : [] };
  } });
  for (const [tenant, count] of [[tenants['basic-lab'], 90], [tenants['trial-lab'], 10]]) {
    for (const active of [true, false]) {
      const entitled = await hasPaidExamAccess(client(active));
      assert.equal(entitled, active);
      const paidTracks = catalogFor(policyFor(tenant), entitled, entitled).filter(track => track.subscription);
      assert.deepEqual(paidTracks.map(track => [track.examCount, track.subscription.examCount, track.subscription.locked]),
        Array(2).fill([5, active ? count : 0, !active]));
    }
  }
  assert.equal(checkoutEnabled(), false);
  assert.deepEqual(await startBilling(null, 'basic-lab', 'fixture', 'billing-checkout'),
    { status: 503, error: 'New subscriptions are paused.' });
});

test('the live checkout exception requires the exact unexpired tenant and learner', async t => {
  const tenant = 'trial-lab';
  const learner = '00000000-0000-4000-8000-000000000001';
  const origin = 'https://exam.example.invalid';
  const entry = { tenant, learner, expiresAt: new Date(Date.now() + 60 * 60_000).toISOString() };
  t.mock.property(process, 'env', {
    VERCEL_ENV: 'production', EXAM_PRODUCTION_AUTH_ENABLED: '1',
    CLERK_PUBLISHABLE_KEY: 'pk_live_' + Buffer.from('clerk.example.invalid$').toString('base64'),
    CLERK_SECRET_KEY: 'sk_live_fixture', EXAM_PRODUCTION_AUTH_ORIGIN: origin,
    EXAM_PRODUCTION_SUBSCRIBER_BANKS_ENABLED: '1', EXAM_STRIPE_CHECKOUT_ENABLED: '0',
    EXAM_STRIPE_LIVE_CHECKOUT_ENABLED: '0', EXAM_STRIPE_RETURN_ORIGIN: origin,
    STRIPE_SECRET_KEY: 'rk_live_fixture', EXAM_STRIPE_PRICE: 'price_fixture',
    EXAM_STRIPE_WEBHOOK_SECRET: 'whsec_fixture', EXAM_INTERNAL_LIVE_CHECKOUT: JSON.stringify(entry)
  });
  const client = { query: async (_sql, args) => {
    assert.deepEqual(args, [true]);
    return { rows: [] };
  } };
  assert.equal(checkoutEnabled(), false);
  assert.equal((await billingStatus(client, tenant, learner)).canCheckout, true);
  for (const [otherTenant, otherLearner] of [['basic-lab', learner], [tenant, 'different-learner']]) {
    assert.equal((await billingStatus(client, otherTenant, otherLearner)).canCheckout, false);
    assert.equal((await startBilling(null, otherTenant, otherLearner, 'billing-checkout')).status, 503);
  }
  process.env.EXAM_INTERNAL_LIVE_CHECKOUT = JSON.stringify({ ...entry, expiresAt: new Date(0).toISOString() });
  assert.equal((await billingStatus(client, tenant, learner)).canCheckout, false);
  assert.equal((await startBilling(null, tenant, learner, 'billing-checkout')).status, 503);
});
