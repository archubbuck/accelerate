import { timingSafeEqual } from 'node:crypto';
import Stripe from 'stripe';
import { stripeBillingEventTypes } from '../server/billing.mjs';

const minute = 60;
const deliveryGrace = 15 * minute;
const deliveryHistory = 30 * 24 * 60 * minute;

export async function hasOverdueDelivery(stripe, now = Date.now()) {
  const end = Math.floor(now / 1000);
  const { data } = await stripe.events.list({
    delivery_success: false,
    types: stripeBillingEventTypes,
    created: { gte: end - deliveryHistory, lte: end - deliveryGrace },
    limit: 1
  });
  // Stripe reports delivery state across the account. The monitored event types
  // currently have one active live webhook destination on this Stripe account.
  return data.length > 0;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET' || process.env.VERCEL_ENV !== 'production') {
    return res.status(404).json({ status: 'unavailable' });
  }
  const secret = process.env.CRON_SECRET;
  const supplied = Buffer.from(req.headers.authorization ?? '');
  const expected = Buffer.from(`Bearer ${secret}`);
  if (!secret || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return res.status(401).json({ status: 'unauthorized' });
  }
  const key = process.env.EXAM_STRIPE_EVENTS_KEY;
  if (!key?.startsWith('rk_live_')) {
    console.error('Stripe delivery monitor is missing its live Events key');
    return res.status(503).json({ status: 'monitor_unconfigured' });
  }
  try {
    const stripe = new Stripe(key, { timeout: 5000, maxNetworkRetries: 1 });
    if (await hasOverdueDelivery(stripe)) {
      console.error('Stripe reports an overdue delivery for an Exam Simulator billing event');
      return res.status(503).json({ status: 'delivery_overdue' });
    }
    console.info('Stripe delivery check healthy');
    return res.json({ status: 'healthy' });
  } catch {
    console.error('Stripe delivery monitor could not read event delivery status');
    return res.status(503).json({ status: 'monitor_failed' });
  }
}
