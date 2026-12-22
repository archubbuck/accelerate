import assert from 'node:assert/strict';
import test from 'node:test';
import { paidTenantState, startTenantBilling } from '../server/tenant-billing.mjs';
import { tenantCheckoutEnabled } from '../server/tenant-licenses.mjs';

const price = 'price_workspace';
const existingPaidThrough = new Date('2027-02-01T00:00:00Z');
const current = { stripe_subscription: 'sub_workspace', quantity: 3, paid_through: existingPaidThrough };
const subscription = {
  id: current.stripe_subscription, status: 'active', latest_invoice: { status: 'paid' },
  cancel_at_period_end: false, items: {
    has_more: false, data: [{ price: { id: price }, quantity: 6, current_period_end: 1804032000 }]
  }
};

function configure(t, extras = {}) {
  t.mock.property(process, 'env', {
    EXAM_STRIPE_PRICE: 'price_individual',
    EXAM_STRIPE_TENANT_PRICE: price,
    EXAM_STRIPE_TENANT_PORTAL_CONFIGURATION: 'bpc_workspace',
    EXAM_STRIPE_TENANT_CHECKOUT_ENABLED: '1',
    ...extras
  });
}

test('tenant capacity requires a paid invoice on the configured licensed item', t => {
  configure(t);
  const next = paidTenantState(current, subscription);
  assert.equal(next.quantity, 6);
  assert.equal(next.paidThrough.getTime(), 1804032000 * 1000);

  const pending = paidTenantState(current, { ...subscription, pending_update: {}, latest_invoice: { status: 'open' } });
  assert.equal(pending.quantity, 3);
  assert.equal(pending.paidThrough, existingPaidThrough);
  const unpaid = paidTenantState({}, { ...subscription, latest_invoice: { status: 'open' } });
  assert.equal(unpaid.quantity, 0);
  assert.equal(unpaid.paidThrough, null);
  const canceled = paidTenantState(current, { ...subscription, status: 'canceled' });
  assert.equal(canceled.quantity, 0);
  assert.equal(canceled.paidThrough, null);
  const otherPrice = { ...subscription, items: { has_more: false, data: [{ price: { id: 'price_individual' }, quantity: 25 }] } };
  assert.equal(paidTenantState({}, otherPrice), null);
  const renewing = paidTenantState(current, { ...subscription, cancel_at_period_end: true });
  assert.equal(renewing.quantity, 6);
  assert.equal(renewing.cancelAtPeriodEnd, true);
  assert.equal(tenantCheckoutEnabled(true), false);
});

test('tenant checkout creates a distinct customer and sends the requested licensed quantity', async t => {
  configure(t);
  const query = t.mock.fn(async () => ({ rows: [] }));
  const createCustomer = t.mock.fn(async () => ({ id: 'cus_workspace' }));
  const createCheckout = t.mock.fn(async () => ({ url: 'https://checkout.stripe.com/fixture' }));
  const empty = async function* () {};
  const stripe = {
    prices: { retrieve: async () => ({ active: true, livemode: false, currency: 'usd', billing_scheme: 'per_unit',
      type: 'recurring', recurring: { interval: 'month', interval_count: 1, usage_type: 'licensed' }, unit_amount: 1200 }) },
    customers: { create: createCustomer },
    subscriptions: { list: empty },
    checkout: { sessions: { list: empty, create: createCheckout } }
  };
  const settings = { origin: 'http://127.0.0.1:4301', live: false };
  await assert.rejects(startTenantBilling({ query }, settings, stripe, 'basic-lab', 'checkout', { quantity: 0 }), { status: 400 });
  const result = await startTenantBilling({ query }, settings, stripe, 'basic-lab', 'checkout', { quantity: 8 });
  assert.equal(result.url, 'https://checkout.stripe.com/fixture');
  assert.deepEqual(createCustomer.mock.calls[0].arguments[0].metadata, { simulator_tenant: 'basic-lab', simulator_kind: 'tenant_licenses' });
  const [session] = createCheckout.mock.calls[0].arguments;
  assert.deepEqual(session.allowed_payment_method_types, ['card']);
  assert.deepEqual(session.line_items, [{ price, quantity: 8 }]);
  assert.equal(session.success_url, settings.origin + '/t/basic-lab/admin/licenses?checkout=success');
});
