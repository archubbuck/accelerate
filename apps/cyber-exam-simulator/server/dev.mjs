import { createServer } from 'node:http';
import account from '../api/account.js';
import simulator from '../api/simulator.js';
import stripeWebhook from '../api/stripe-webhook.js';
import health from '../api/health.js';
import notFound from '../api/404.js';

createServer(async (req, res) => {
  res.status = status => { res.statusCode = status; return res; };
  res.json = data => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(data)); };
  const url = new URL(req.url, 'http://127.0.0.1:4301');
  if (url.pathname === '/api/v1/account') return account(req, res);
  if (url.pathname === '/api/health') return health(req, res);
  if (url.pathname === '/api/stripe-webhook') return stripeWebhook(req, res);
  const route = url.pathname.match(/^\/api\/v1\/tenants\/([^/]+)\/([^/]+)$/);
  if (!route) return notFound(req, res);
  req.query = { tenant: route[1], action: route[2], id: url.searchParams.get('id') };
  for (const field of ['before', 'search', 'access', 'format', 'variant', 'track', 'status', 'category', 'priority', 'activity', 'assignment', 'type', 'question', 'review', 'q', 'classification', 'audit', 'from', 'to', 'tier']) {
    if (url.searchParams.has(field)) req.query[field] = url.searchParams.get(field);
  }
  if (req.method === 'POST') {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    try { req.body = JSON.parse(Buffer.concat(chunks).toString()); }
    catch { return res.status(400).json({ error: 'Invalid JSON.' }); }
  }
  return simulator(req, res);
}).listen(4301, '127.0.0.1');
