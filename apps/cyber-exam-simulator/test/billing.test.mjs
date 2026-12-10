import assert from 'node:assert/strict';
import { test } from 'node:test';
import Stripe from 'stripe';
import { billingAvailable, paidTrack, verifyStripeEvent } from '../server/billing.mjs';

test('Preview billing verifies the original webhook bytes and rejects live credentials', t => {
  t.mock.method(Date, 'now', () => 1_800_000_000_000);
  t.mock.property(process, 'env', {
    ...process.env, VERCEL_ENV: 'preview', STRIPE_SECRET_KEY: 'sk_test_fixture',
    EXAM_STRIPE_PRICE: 'price_fixture', EXAM_STRIPE_PAID_TRACK: 'comptia-cloud',
    EXAM_STRIPE_RETURN_ORIGIN: 'https://example.invalid', EXAM_STRIPE_WEBHOOK_SECRET: 'whsec_fixture'
  });
  assert.equal(paidTrack(), 'comptia-cloud');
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
  assert.equal(paidTrack(), null);
});
