import { createServer } from 'node:http';
import simulator from '../api/simulator.js';
import health from '../api/health.js';

createServer(async (req, res) => {
  res.status = status => { res.statusCode = status; return res; };
  res.json = data => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(data)); };
  const url = new URL(req.url, 'http://127.0.0.1:4301');
  if (url.pathname === '/api/health') return health(req, res);
  const route = url.pathname.match(/^\/api\/v1\/tenants\/([^/]+)\/([^/]+)$/);
  if (!route) return res.status(404).json({ error: 'Endpoint unavailable.' });
  req.query = { tenant: route[1], action: route[2], id: url.searchParams.get('id') };
  if (req.method === 'POST') {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    try { req.body = JSON.parse(Buffer.concat(chunks).toString()); }
    catch { return res.status(400).json({ error: 'Invalid JSON.' }); }
  }
  return simulator(req, res);
}).listen(4301, '127.0.0.1');
