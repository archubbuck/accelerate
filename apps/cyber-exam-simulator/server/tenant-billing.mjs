import { RequestError } from './attempts.mjs';
import { scoped } from './database.mjs';
import { lockTenantBilling, maxTenantSeats, tenantCheckoutEnabled, tenantPrice, tenantSubscription } from './tenant-licenses.mjs';

const ended = new Set(['canceled', 'incomplete_expired']);
const terminated = new Set([...ended, 'unpaid', 'paused']);

export function tenantPortalConfiguration() {
  const value = process.env.EXAM_STRIPE_TENANT_PORTAL_CONFIGURATION;
  return /^bpc_[a-zA-Z0-9]+$/.test(value ?? '') && value !== process.env.EXAM_STRIPE_PORTAL_CONFIGURATION ? value : null;
}

export async function tenantOffer(stripe, live) {
  const id = tenantPrice();
  if (!id) return null;
  const price = await stripe.prices.retrieve(id);
  if (!price.active || price.livemode !== live || price.currency !== 'usd' || price.type !== 'recurring' || price.billing_scheme !== 'per_unit'
    || price.recurring?.interval !== 'month' || price.recurring.interval_count !== 1
    || price.recurring.usage_type !== 'licensed' || !Number.isSafeInteger(price.unit_amount) || price.unit_amount < 1
    || price.transform_quantity != null || price.custom_unit_amount != null) {
    throw new RequestError(503, 'The tenant license price is unavailable.');
  }
  return { unitAmount: price.unit_amount, currency: price.currency, interval: price.recurring.interval };
}

function subscriptionItem(subscription) {
  if (subscription.items.has_more || subscription.items.data.length !== 1) return null;
  const [item] = subscription.items.data;
  return item.price.id === tenantPrice() ? item : null;
}

function quantityFrom(body) {
  const { quantity } = body;
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > maxTenantSeats) {
    throw new RequestError(400, `Choose between 1 and ${maxTenantSeats} licenses.`);
  }
  return quantity;
}

export function paidTenantState(record, subscription) {
  const same = record.stripe_subscription === subscription.id;
  const item = subscriptionItem(subscription);
  if (!same && (!item || (record.stripe_subscription && ended.has(subscription.status)))) return null;

  let quantity = same ? record.quantity : 0;
  let paidThrough = same ? record.paid_through : null;
  if (!item || terminated.has(subscription.status)) {
    quantity = 0;
    paidThrough = null;
  } else if (!subscription.pending_update && subscription.status === 'active' && subscription.latest_invoice?.status === 'paid'
      && Number.isSafeInteger(item.quantity) && item.quantity > 0 && Number.isSafeInteger(item.current_period_end)) {
    quantity = Math.min(item.quantity, maxTenantSeats);
    paidThrough = new Date(item.current_period_end * 1000);
  } else if (Number.isSafeInteger(item.quantity) && item.quantity >= 0) {
    quantity = Math.min(quantity, item.quantity);
  }
  return { id: subscription.id, status: subscription.status, quantity, paidThrough, cancelAtPeriodEnd: subscription.cancel_at_period_end };
}

async function saveSubscription(client, record, subscription, settings) {
  if (subscription.customer !== record.stripe_customer || subscription.livemode !== settings.live) return;
  const saved = paidTenantState(record, subscription);
  if (!saved) return;
  await client.query(`
    UPDATE simulator_tenant_subscription SET stripe_subscription = $1, status = $2, quantity = $3,
      paid_through = $4, cancel_at_period_end = $5 WHERE stripe_customer = $6
  `, [saved.id, saved.status, saved.quantity, saved.paidThrough, saved.cancelAtPeriodEnd, record.stripe_customer]);
}

export function syncTenantStripeEvent(settings, stripe, tenant, customer, id) {
  if (!tenantPrice()) return;
  return scoped(tenant, '', async client => {
    await lockTenantBilling(client, tenant, settings.live);
    const record = await tenantSubscription(client, settings.live);
    if (record?.stripe_customer !== customer) return;
    if (record.stripe_subscription && record.stripe_subscription !== id && !ended.has(record.status)) {
      const previous = await stripe.subscriptions.retrieve(record.stripe_subscription);
      if (!ended.has(previous.status)) return;
    }
    const subscription = await stripe.subscriptions.retrieve(id, { expand: ['latest_invoice'] });
    await saveSubscription(client, record, subscription, settings);
  }, { tenantBilling: 'webhook' });
}

export async function startTenantBilling(client, settings, stripe, tenant, action, body) {
  const portal = tenantPortalConfiguration();
  if (!portal) throw new RequestError(503, 'Tenant billing is unavailable.');
  const { live, origin } = settings;
  const returnUrl = new URL('/t/' + tenant + '/admin/licenses', origin);
  await lockTenantBilling(client, tenant, live);
  let record = await tenantSubscription(client, live);

  if (action === 'portal') {
    if (!record) throw new RequestError(404, 'Start checkout before opening the billing portal.');
    const result = await stripe.billingPortal.sessions.create({
      customer: record.stripe_customer, return_url: returnUrl.href, configuration: portal
    });
    return { url: result.url };
  }

  if (!tenantCheckoutEnabled(live)) throw new RequestError(503, 'License purchases are paused.');
  const quantity = quantityFrom(body);
  if (action === 'resize') {
    if (!record?.stripe_subscription || !record.status || ended.has(record.status)) {
      throw new RequestError(409, 'Start checkout before changing your license quantity.');
    }
    const subscription = await stripe.subscriptions.retrieve(record.stripe_subscription);
    const item = subscriptionItem(subscription);
    if (subscription.customer !== record.stripe_customer || subscription.livemode !== live
        || subscription.status !== 'active' || !item || subscription.cancel_at_period_end) {
      throw new RequestError(409, 'Resolve the subscription status in Manage billing before changing quantity.');
    }
    if (subscription.pending_update) throw new RequestError(409, 'Complete the pending payment in Manage billing first.');
    if (item.quantity === quantity) return { saved: true };
    const { rows: [highest] } = await client.query(
      'SELECT max(slot) AS slot FROM simulator_tenant_seat WHERE live_mode = $1', [live]);
    if (quantity < highest.slot) {
      throw new RequestError(409, 'Release assignments in seats above the new quantity before reducing it.');
    }
    const updated = await stripe.subscriptions.update(subscription.id, {
      items: [{ id: item.id, quantity }], payment_behavior: 'pending_if_incomplete',
      proration_behavior: 'always_invoice', expand: ['latest_invoice']
    });
    await saveSubscription(client, record, updated, settings);
    return updated.pending_update
      ? { pending: true, url: updated.latest_invoice?.hosted_invoice_url ?? null }
      : { saved: true };
  }

  await tenantOffer(stripe, live);
  if (!record) {
    const customer = await stripe.customers.create({
      metadata: { simulator_tenant: tenant, simulator_kind: 'tenant_licenses' }
    }, { idempotencyKey: 'exam-tenant-customer:' + tenant + ':' + (live ? 'live' : 'test') });
    await client.query('INSERT INTO simulator_tenant_subscription (tenant, live_mode, stripe_customer) VALUES ($1, $2, $3)',
      [tenant, live, customer.id]);
    record = { stripe_customer: customer.id };
  }

  const customer = record.stripe_customer;
  for await (const subscription of stripe.subscriptions.list({ customer, status: 'all', limit: 20 })) {
    if (!ended.has(subscription.status)) throw new RequestError(409, 'A tenant subscription already exists. Open Manage billing.');
  }
  for await (const session of stripe.checkout.sessions.list({ customer, status: 'open', limit: 10 })) {
    if (session.mode !== 'subscription') continue;
    const { data, has_more } = await stripe.checkout.sessions.listLineItems(session.id, { limit: 2 });
    if (!has_more && data.length === 1 && data[0].price?.id === tenantPrice() && data[0].quantity === quantity && session.url) {
      return { url: session.url };
    }
    await stripe.checkout.sessions.expire(session.id);
  }
  returnUrl.searchParams.set('checkout', 'success');
  const success_url = returnUrl.href;
  returnUrl.searchParams.set('checkout', 'canceled');
  const session = await stripe.checkout.sessions.create({
    mode: 'subscription', customer, allowed_payment_method_types: ['card'], line_items: [{ price: tenantPrice(), quantity }],
    ...(live && { adaptive_pricing: { enabled: false } }),
    success_url, cancel_url: returnUrl.href
  });
  if (!session.url) throw new Error('Stripe did not return a hosted checkout URL');
  return { url: session.url };
}
