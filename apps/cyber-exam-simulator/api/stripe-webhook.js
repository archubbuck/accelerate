import { previewEnabled } from '../server/session.mjs';
import { billingAvailable, syncStripeEvent, verifyStripeEvent } from '../server/billing.mjs';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if ((!previewEnabled() && process.env.VERCEL_ENV !== 'production') || !billingAvailable() || req.method !== 'POST') {
    return res.status(404).json({ error: 'Endpoint unavailable.' });
  }

  let event;
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 1024 * 1024) return res.status(413).json({ error: 'Event is too large.' });
      chunks.push(chunk);
    }
    event = verifyStripeEvent(Buffer.concat(chunks), req.headers['stripe-signature']);
  } catch {
    return res.status(400).json({ error: 'Invalid Stripe event.' });
  }

  try {
    await syncStripeEvent(event);
    return res.json({ received: true });
  } catch (error) {
    console.error('Stripe webhook sync failed', { code: error.code ?? 'unexpected', event: event.id });
    return res.status(500).json({ error: 'Event could not be synchronized.' });
  }
}
