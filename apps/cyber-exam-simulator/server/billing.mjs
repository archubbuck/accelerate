import Stripe from 'stripe';
import { tenants } from './catalog.mjs';
import { subscriptionBank, subscriptionTracks } from './exam-content.mjs';
import { productionIdentityConfig } from './production-identity.mjs';
import { scoped } from './database.mjs';
import { changeSeat, licensedThrough, tenantCheckoutEnabled, tenantLicenses, tenantPrice } from './tenant-licenses.mjs';
import { startTenantBilling, syncTenantStripeEvent, tenantOffer, tenantPortalConfiguration } from './tenant-billing.mjs';

export const stripeBillingEventTypes = Object.freeze([
  'checkout.session.completed', 'invoice.paid', 'invoice.payment_failed',
  'customer.subscription.updated', 'customer.subscription.deleted'
]);
const watchedEvents = new Set(stripeBillingEventTypes);
const ended = new Set(['canceled', 'incomplete_expired']);

const liveMode = () => process.env.VERCEL_ENV === 'production';
const productionBanksEnabled = () => process.env.EXAM_PRODUCTION_SUBSCRIBER_BANKS_ENABLED === '1';

export function checkoutEnabled() {
  return process.env.EXAM_STRIPE_CHECKOUT_ENABLED === '1'
    && (!liveMode() || process.env.EXAM_STRIPE_LIVE_CHECKOUT_ENABLED === '1')
    && subscriptionTracks.some(track => subscriptionBank(track, productionBanksEnabled()).length > 0);
}

function internalCheckout(tenant, learner) {
  if (!liveMode() || !productionBanksEnabled() || !tenant || !learner) return null;
  try {
    const entry = JSON.parse(process.env.EXAM_INTERNAL_LIVE_CHECKOUT ?? 'null');
    const expiresAt = Date.parse(entry?.expiresAt);
    const remaining = expiresAt - Date.now();
    if (entry?.tenant === tenant && entry.learner === learner && remaining > 0 && remaining <= 2 * 60 * 60_000) {
      return { expiresAt: Math.floor(expiresAt / 1000), reference: `exam-internal:${tenant}:${learner}` };
    }
  } catch {
    return null;
  }
  return null;
}

function config() {
  const key = process.env.STRIPE_SECRET_KEY;
  const price = process.env.EXAM_STRIPE_PRICE;
  const secret = process.env.EXAM_STRIPE_WEBHOOK_SECRET;
  const origin = process.env.EXAM_STRIPE_RETURN_ORIGIN;
  const live = liveMode();
  const keyPrefix = live ? /^(sk|rk)_live_/ : /^(sk|rk)_test_/;
  const identity = live ? productionIdentityConfig() : null;
  if ((live && (!identity || identity.origin !== origin)) || !keyPrefix.test(key ?? '')
    || !price?.startsWith('price_') || !secret?.startsWith('whsec_')) return null;
  try {
    const url = new URL(origin);
    if (url.origin !== origin || (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === '127.0.0.1'))) return null;
  } catch {
    return null;
  }
  const portal = process.env.EXAM_STRIPE_PORTAL_CONFIGURATION;
  if (portal && !/^bpc_[a-zA-Z0-9]+$/.test(portal)) return null;
  return { key, price, secret, origin, live, portal };
}

export function billingAvailable() {
  return Boolean(config());
}

const stripeFor = settings => new Stripe(settings.key, { timeout: 5000, maxNetworkRetries: 1 });
const billingReturn = (settings, tenant) => new URL('/t/' + tenant + '/billing', settings.origin);
const lockLearner = (client, tenant, learner) =>
  client.query("SELECT pg_advisory_xact_lock(hashtextextended('billing:' || $1 || ':' || $2, 0))", [tenant, learner]);

async function billingRow(client) {
  const { rows: [record] } = await client.query('SELECT * FROM simulator_billing WHERE live_mode = $1', [liveMode()]);
  return record;
}

export const paidAccessPredicate = 'paid_through > clock_timestamp()';

export async function hasPaidAccess(client) {
  const { rows: [record] } = await client.query(
    `SELECT ${paidAccessPredicate} AS active FROM simulator_billing WHERE live_mode = $1`, [liveMode()]);
  return record?.active === true;
}

export async function hasPaidExamAccess(client) {
  if (!liveMode() || productionBanksEnabled()) {
    return await hasPaidAccess(client) || Boolean(await licensedThrough(client, liveMode()));
  }

  // Production banks can be exercised only by the one expiring synthetic billing grant.
  let canary;
  try {
    canary = JSON.parse(process.env.EXAM_PRODUCTION_BANK_CANARY ?? 'null');
  } catch {
    return false;
  }
  if (!canary || canary.tenant !== 'basic-lab' || typeof canary.learner !== 'string'
    || typeof canary.customer !== 'string' || typeof canary.expiresAt !== 'string'
    || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(canary.learner)
    || !/^cus_exam_bank_canary_[a-f0-9]{32}$/.test(canary.customer)
    || !Number.isFinite(Date.parse(canary.expiresAt)) || Date.parse(canary.expiresAt) <= Date.now()) return false;

  const { rows: [result] } = await client.query(`
    SELECT EXISTS (
      SELECT 1 FROM simulator_billing
      WHERE tenant = $1 AND learner = $2::uuid AND stripe_customer = $3 AND live_mode
        AND subscription_status = 'active' AND ${paidAccessPredicate}
        AND tenant = current_setting('exam.tenant', true)
        AND learner::text = current_setting('exam.learner', true)
        AND $4::timestamptz > clock_timestamp()
    ) AS active
  `, [canary.tenant, canary.learner, canary.customer, canary.expiresAt]);
  return result?.active === true;
}

export async function billingStatus(client, tenant, learner) {
  const record = await billingRow(client);
  const tenantPaidThrough = !liveMode() || productionBanksEnabled() ? await licensedThrough(client, liveMode()) : null;
  return {
    available: billingAvailable(),
    tenantPaidThrough,
    canCheckout: !tenantPaidThrough && Boolean(checkoutEnabled() || internalCheckout(tenant, learner)) && billingAvailable(),
    canManage: Boolean(record),
    subscribed: Boolean(record?.stripe_subscription && !ended.has(record.subscription_status)),
    hasPaidAccess: Boolean(tenantPaidThrough || (record?.paid_through && record.paid_through.getTime() > Date.now())),
    paidThrough: record?.paid_through ?? null,
    status: record?.subscription_status ?? null,
    cancelAtPeriodEnd: record?.cancel_at_period_end ?? false
  };
}

export async function startBilling(client, tenant, learner, action) {
  const internal = action === 'billing-checkout' ? internalCheckout(tenant, learner) : null;
  if (action === 'billing-checkout' && !checkoutEnabled() && !internal) {
    return { status: 503, error: 'New subscriptions are paused.' };
  }
  const settings = config();
  if (!settings) return { status: 503, error: 'Billing is unavailable.' };
  const stripe = stripeFor(settings);
  const returnUrl = billingReturn(settings, tenant);
  await lockLearner(client, tenant, learner);
  let record = await billingRow(client);
  if (action === 'billing-checkout' && (!liveMode() || productionBanksEnabled()) && await licensedThrough(client, liveMode())) {
    return { status: 409, error: 'Your tenant already provides certification access.' };
  }

  if (action === 'billing-portal') {
    if (!record) return { status: 404, error: 'Start checkout before opening the billing portal.' };
    const session = await stripe.billingPortal.sessions.create({
      customer: record.stripe_customer, return_url: returnUrl.href,
      ...(settings.portal && { configuration: settings.portal })
    });
    return { url: session.url };
  }

  if (!record) {
    const customer = await stripe.customers.create({
      metadata: { simulator_tenant: tenant, simulator_learner: learner }
    }, { idempotencyKey: 'exam-customer:' + tenant + ':' + learner + (settings.live ? ':live' : '') });
    await client.query('INSERT INTO simulator_billing (tenant, learner, stripe_customer, live_mode) VALUES ($1, $2, $3, $4)',
      [tenant, learner, customer.id, settings.live]);
    record = { stripe_customer: customer.id };
  }

  const customer = record.stripe_customer;
  const subscriptions = stripe.subscriptions.list({ customer, status: 'all', limit: 20 });
  for await (const subscription of subscriptions) {
    if (!ended.has(subscription.status)) {
      return { status: 409, error: 'A subscription already exists. Open Manage billing to view it.' };
    }
  }

  const sessions = stripe.checkout.sessions.list({ customer, status: 'open', limit: 10 });
  for await (const session of sessions) {
    if (session.mode === 'subscription' && session.url
      && (!internal || (session.client_reference_id === internal.reference && session.expires_at <= internal.expiresAt))) {
      return { url: session.url };
    }
  }

  if (internal && internal.expiresAt < Date.now() / 1000 + 30 * 60 + 10) {
    return { status: 503, error: 'The internal checkout window is closing.' };
  }
  returnUrl.searchParams.set('checkout', 'success');
  const successUrl = returnUrl.href;
  returnUrl.searchParams.set('checkout', 'canceled');
  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    customer,
    ...(settings.live && { adaptive_pricing: { enabled: false } }),
    line_items: [{ price: settings.price, quantity: 1 }],
    success_url: successUrl,
    cancel_url: returnUrl.href,
    ...(internal && { client_reference_id: internal.reference, expires_at: internal.expiresAt })
  });
  if (!session.url) throw new Error('Stripe did not return a hosted checkout URL');
  return { url: session.url };
}

export async function tenantLicenseRequest(client, tenant, actor, body, clerk) {
  if (!tenantPrice()) return body ? { error: 'Tenant licensing is unavailable.', status: 503 } : { configured: false };
  const settings = config();
  const live = liveMode();
  const operation = body?.operation;
  if (operation === 'assign' || operation === 'release') return changeSeat(client, tenant, actor, live, body);
  const billing = settings && tenantPortalConfiguration();
  const canPurchase = Boolean(billing && tenantCheckoutEnabled(live) && (!live || productionBanksEnabled()));
  if (!body) {
    const state = await tenantLicenses(client, live, clerk);
    return { ...state, configured: true, canPurchase, billingAvailable: Boolean(billing),
      offer: canPurchase ? await tenantOffer(stripeFor(settings), live) : null };
  }
  if (!billing || (operation !== 'portal' && !canPurchase)) return { error: 'Tenant checkout is unavailable.', status: 503 };
  return startTenantBilling(client, settings, stripeFor(settings), tenant, operation, body);
}

export function verifyStripeEvent(rawBody, signature) {
  const settings = config();
  if (!settings) return null;
  return stripeFor(settings).webhooks.constructEvent(rawBody, signature, settings.secret);
}

function subscriptionId(event) {
  const object = event.data.object;
  if (event.type.startsWith('customer.subscription.')) return object.id;
  if (event.type === 'checkout.session.completed') return object.subscription;
  return object.parent?.subscription_details?.subscription ?? object.subscription;
}

export async function syncStripeEvent(event) {
  const settings = config();
  if (!settings || event.livemode !== settings.live || !watchedEvents.has(event.type)) return;
  const customerId = event.data.object.customer;
  const id = subscriptionId(event);
  if (typeof customerId !== 'string' || typeof id !== 'string') return;
  const stripe = stripeFor(settings);
  const customer = await stripe.customers.retrieve(customerId);
  const tenant = customer.metadata?.simulator_tenant;
  if (typeof tenant !== 'string' || !Object.hasOwn(tenants, tenant)) return;
  if (customer.metadata?.simulator_kind === 'tenant_licenses') {
    return syncTenantStripeEvent(settings, stripe, tenant, customerId, id);
  }
  const learner = customer.metadata?.simulator_learner;
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(learner ?? '')) return;

  await scoped(tenant, learner, async client => {
    await lockLearner(client, tenant, learner);
    const record = await billingRow(client);
    if (record?.stripe_customer !== customerId) return;
    const subscription = await stripe.subscriptions.retrieve(id, { expand: ['latest_invoice'] });
    if (subscription.customer !== customerId || subscription.livemode !== settings.live) return;

    const item = subscription.items.data.find(entry => entry.price.id === settings.price);
    const sameSubscription = record.stripe_subscription === subscription.id;
    if (!item && !sameSubscription) return;
    if (!sameSubscription && record.stripe_subscription && ended.has(subscription.status)) return;

    let paidThrough = sameSubscription ? record.paid_through : null;
    if (!item || ended.has(subscription.status) || ['unpaid', 'paused'].includes(subscription.status)) {
      paidThrough = null;
    } else if (subscription.status === 'active' && subscription.latest_invoice?.status === 'paid') {
      paidThrough = new Date(item.current_period_end * 1000);
    }
    await client.query(`UPDATE simulator_billing SET stripe_subscription = $1, subscription_status = $2,
      paid_through = $3, cancel_at_period_end = $4 WHERE stripe_customer = $5`,
    [subscription.id, subscription.status, paidThrough, subscription.cancel_at_period_end, customerId]);
  });
}
