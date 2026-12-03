import process from 'node:process';
import { Buffer } from 'node:buffer';
import { handleGeneration } from '../server/handle-generation.ts';

const bodyLimit = 256 * 1024;

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'POST') {
      return Response.json({ error: 'Use POST to generate a page.' }, { status: 405, headers: { Allow: 'POST' } });
    }
    if (request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
      return Response.json({ error: 'Send an application/json request.' }, { status: 415 });
    }
    if (Number(request.headers.get('content-length')) > bodyLimit) {
      return Response.json({ error: 'The page builder request is too large.' }, { status: 413 });
    }

    let input: unknown;
    try {
      const body = await request.text();
      if (Buffer.byteLength(body) > bodyLimit) {
        return Response.json({ error: 'The page builder request is too large.' }, { status: 413 });
      }
      input = JSON.parse(body);
    } catch {
      return Response.json({ error: 'The page builder request is invalid JSON.' }, { status: 400 });
    }
    const oidcToken = process.env.VERCEL === '1' ? request.headers.get('x-vercel-oidc-token') : null;
    return handleGeneration(input, oidcToken ?? undefined);
  },
};
