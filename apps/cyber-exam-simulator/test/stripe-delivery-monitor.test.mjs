import assert from 'node:assert/strict';
import test from 'node:test';
import { hasOverdueDelivery } from '../api/stripe-delivery-monitor.js';
import { stripeBillingEventTypes } from '../server/billing.mjs';

test('delivery check queries only events outside the delivery grace period', async () => {
  const now = Date.parse('2026-12-11T12:00:00Z');
  const list = async filters => {
    assert.deepEqual(filters, {
      delivery_success: false,
      types: stripeBillingEventTypes,
      created: { gte: now / 1000 - 30 * 86400, lte: now / 1000 - 15 * 60 },
      limit: 1
    });
    return { data: [] };
  };
  assert.equal(await hasOverdueDelivery({ events: { list } }, now), false);
});

test('an overdue event produces a positive result and provider failures propagate', async () => {
  assert.equal(await hasOverdueDelivery({ events: { list: async () => ({ data: [{}] }) } }), true);
  await assert.rejects(hasOverdueDelivery({
    events: { list: async () => { throw new Error('Provider unavailable'); } }
  }), /Provider unavailable/);
});
