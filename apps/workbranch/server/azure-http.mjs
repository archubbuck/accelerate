import { connectionInput, createAzureClient, RequestError } from './azure-boards.mjs';

function publicConnection(row) {
  return row ? { id: row.connectionId, organization: row.organization, project: row.project, writeEnabled: row.writeEnabled === true } : null;
}

export function createAzureHandler({ publishableKey, authenticate, store, createClient = createAzureClient }) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const method = req.method;
    const action = typeof req.query?.action === 'string' ? req.query.action : '';
    if (method === 'GET' && action === 'config') {
      return res.status(200).json({ publishableKey: publishableKey || null });
    }
    try {
      if (!publishableKey || !store) throw new RequestError(503, 'not_configured');
      const user = await authenticate(req);
      if (!user) throw new RequestError(401, 'sign_in');
      if (action === 'connection') {
        if (method === 'GET') return res.status(200).json({ connection: publicConnection(await store.get(user)) });
        if (method === 'PUT') {
          if (!req.headers['content-type']?.startsWith('application/json')) throw new RequestError(400, 'invalid_connection');
          const input = connectionInput(req.body);
          await createClient(input).validate(input.writeEnabled);
          return res.status(200).json({ connection: publicConnection(await store.save(user, input)) });
        }
        if (method === 'DELETE') {
          await store.remove(user);
          return res.status(200).json({ connection: null });
        }
      }
      if ((method === 'GET' && (action === 'board' || action === 'item')) ||
          (method === 'PATCH' && action === 'item')) {
        const row = await store.get(user);
        if (!row || req.query.connection !== row.connectionId) throw new RequestError(409, 'connection_changed');
        const client = createClient({ organization: row.organization, project: row.project, pat: store.decrypt(user, row) });
        const assertConnection = async () => {
          if ((await store.get(user))?.connectionId !== row.connectionId) throw new RequestError(409, 'connection_changed');
        };
        if (method === 'PATCH') {
          if (row.writeEnabled !== true) throw new RequestError(403, 'azure_read_only');
          if (!req.headers['content-type']?.startsWith('application/json')) throw new RequestError(400, 'invalid_edit');
          const result = await client.update(Number(req.query.id), req.body, assertConnection);
          await assertConnection();
          return res.status(200).json(result);
        }
        const result = action === 'board' ? await client.board() : await client.details(Number(req.query.id));
        await assertConnection();
        return res.status(200).json(result);
      }
      return res.status(405).json({ error: 'unsupported_operation' });
    } catch (error) {
      if (error instanceof RequestError) return res.status(error.status).json({ error: error.code });
      console.error('Workbranch Azure Boards request failed');
      return res.status(500).json({ error: 'integration_error' });
    }
  };
}
