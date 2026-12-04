import { Readable } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Pool } from 'pg';
import { createAdminHandler } from '../server/admin-handler.ts';

let dispatch: ReturnType<typeof createAdminHandler> | undefined;

export default async function workbranchAdmin(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!process.env.WORKBRANCH_DATABASE_URL) {
    res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ error: 'Administration is unavailable in this environment' }));
    return;
  }
  if (!dispatch) {
    const pool = new Pool({
      connectionString: process.env.WORKBRANCH_DATABASE_URL,
      max: 4,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 10000,
    });
    pool.on('error', () => console.error('Workbranch database client disconnected'));
    dispatch = createAdminHandler(pool);
  }
  try {
    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(', ') : value);
    }
    const method = req.method ?? 'GET';
    const input: RequestInit & { duplex?: 'half' } = { method, headers };
    if (method !== 'GET' && method !== 'HEAD') {
      input.body = Readable.toWeb(req) as ReadableStream<Uint8Array>;
      input.duplex = 'half';
    }
    const url = new URL(req.url ?? '/api/workbranch-admin', 'http://workbranch.internal');
    const result = await dispatch(new Request(url, input));
    result.headers.forEach((value, key) => res.setHeader(key, value));
    res.statusCode = result.status;
    res.end(Buffer.from(await result.arrayBuffer()));
  } catch {
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ error: 'Administration request failed' }));
  }
}
