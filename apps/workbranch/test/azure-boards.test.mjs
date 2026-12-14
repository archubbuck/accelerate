import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { connectionInput, createAzureClient } from '../server/azure-boards.mjs';
import { openPat, sealPat } from '../server/azure-credentials.mjs';
import { createAzureHandler } from '../server/azure-http.mjs';

const input = { organization: 'sample-org', project: 'Delivery Team', pat: 'syntheticPAT' };
const json = (value, status = 200, headers = {}) => Response.json(value, { status, headers });
const workItem = (id, project = input.project, relations = []) => ({
  id, fields: {
    'System.TeamProject': project, 'System.Title': 'Item ' + id, 'System.WorkItemType': 'Story',
    'System.State': 'Peer review', 'Microsoft.VSTS.Common.Priority': 2,
  }, relations,
});
const parent = url => ({ rel: 'System.LinkTypes.Hierarchy-Reverse', url });

test('scopes the WIQL query, batches reads and returns only accessible project items', async () => {
  const batches = [];
  const client = createAzureClient(input, {
    fetcher: async (url, request) => {
      assert.equal(url.origin, 'https://dev.azure.com');
      assert.equal(request.redirect, 'error');
      assert.equal(url.searchParams.get('api-version'), '7.1');
      assert.equal(request.headers.authorization, 'Basic ' + Buffer.from(':' + input.pat).toString('base64'));
      if (url.pathname.endsWith('/wiql')) {
        assert.match(url.pathname, /\/Delivery%20Team\//);
        assert.match(JSON.parse(request.body).query, /\[System.TeamProject\] = @project/);
        return json({ workItems: Array.from({ length: 251 }, (_, index) => ({ id: index + 1 })) });
      }
      if (url.pathname.endsWith('/workitemtypes')) return json({ value: [{ name: 'Story', states: [{ name: 'Peer review' }] }] });
      const body = JSON.parse(request.body);
      assert.equal(body.$expand, 'Relations');
      assert.equal(request.method, 'POST');
      batches.push(body.ids.length);
      return json({ value: body.ids.filter(id => id !== 4).map(id => {
        if (id === 1) return workItem(id, input.project, [parent('https://dev.azure.com/sample-org/_apis/wit/workItems/5')]);
        if (id === 2) return workItem(id, 'Another Project');
        if (id === 3) return workItem(id, input.project, [parent('https://dev.azure.com/sample-org/_apis/wit/workItems/4')]);
        return workItem(id);
      }) });
    },
  });
  const board = await client.board();
  assert.deepEqual(batches, [200, 50]);
  assert.equal(board.limited, true);
  assert.equal(board.omitted, true);
  assert.equal(board.items.length, 248);
  assert.deepEqual(board.types, [{ name: 'Story', states: ['Peer review'] }]);
  assert.equal(board.items[0].state, 'Peer review');
  assert.equal(board.items[0].parentId, 5);
  assert.equal(board.items[1].parentId, null);
  assert.equal(board.items[1].parentUnavailable, true);
  assert.equal(board.items[0].url, 'https://dev.azure.com/sample-org/Delivery%20Team/_workitems/edit/1');
});

test('resolves Azure parent fields and scoped relation URLs without linking foreign or hidden items', async () => {
  const items = [
    workItem(1),
    workItem(2, input.project, [parent('https://dev.azure.com/sample-org/Delivery%20Team/_apis/wit/workItems/1')]),
    workItem(3, input.project, [parent('https://sample-org.visualstudio.com/_apis/wit/workItems/2')]),
    workItem(4),
    workItem(5, input.project, [parent('https://other-org.visualstudio.com/_apis/wit/workItems/1')]),
    workItem(6),
    workItem(7, input.project, [{ rel: 'System.LinkTypes.Related', url: 'https://dev.azure.com/sample-org/_apis/wit/workItems/1' }]),
  ];
  items[3].fields['System.Parent'] = 3;
  items[5].fields['System.Parent'] = 99;
  const client = createAzureClient(input, {
    fetcher: async url => {
      if (url.pathname.endsWith('/wiql')) return json({ workItems: items.map(({ id }) => ({ id })) });
      if (url.pathname.endsWith('/workitemtypes')) return json({ value: [] });
      return json({ value: items });
    },
  });
  const board = await client.board();
  assert.deepEqual(board.items.map(({ parentId, parentUnavailable }) => [parentId, parentUnavailable]), [
    [null, false], [1, false], [2, false], [3, false], [null, true], [null, true], [null, false],
  ]);
});

test('scoped details include standard, custom and unset fields as safe display text', async () => {
  const client = createAzureClient(input, {
    fetcher: async url => {
      if (url.pathname.endsWith('/wiql')) return json({ workItems: [{ id: 1 }] });
      if (url.pathname.endsWith('/workitems/1')) {
        assert.equal(url.searchParams.has('fields'), false);
        return json({ id: 1, rev: 2, fields: {
          'System.TeamProject': input.project, 'System.WorkItemType': 'User Story',
          'System.AssignedTo': { displayName: 'Sam Rivera', uniqueName: 'sam@example.com' },
          'System.Description': '<p onclick="abc()">Plain <strong>text</strong></p><script>bad()</script><img src="https://example.com/">',
          'Custom.ReferenceCode': '<AB>',
          'Custom.ReleaseNotes': '<p>Ready</p><p>Verified</p>',
          'Custom.Enabled': false,
          'Custom.Score': 0,
        } });
      }
      if (url.pathname.endsWith('/workitemtypes/User%20Story/fields')) {
        return json({ value: [
          { referenceName: 'Custom.Owner', name: 'Release owner' },
          { referenceName: 'Custom.ReferenceCode', name: 'Reference code' },
        ] });
      }
      assert.match(url.pathname, /\/wit\/fields$/);
      return json({ value: [{ referenceName: 'Custom.ReleaseNotes', name: 'Release notes', type: 'html' }] });
    },
  });
  const { fields } = await client.details(1);
  const byName = Object.fromEntries(fields.map(field => [field.referenceName, [field.label, field.value]]));
  assert.equal(byName['System.Id'][1], '1');
  assert.equal(byName['System.Rev'][1], '2');
  assert.equal(byName['System.AssignedTo'][1], 'Sam Rivera');
  assert.equal(byName['System.Description'][1], 'Plain text');
  assert.deepEqual(byName['Custom.Owner'], ['Release owner', null]);
  assert.deepEqual(byName['Custom.ReferenceCode'], ['Reference code', '<AB>']);
  assert.deepEqual(byName['Custom.ReleaseNotes'], ['Release notes', 'Ready\n\nVerified']);
  assert.deepEqual(byName['Custom.Enabled'], ['Enabled', 'false']);
  assert.deepEqual(byName['Custom.Score'], ['Score', '0']);
  await assert.rejects(client.details(2), { code: 'azure_not_found' });
});

test('details retain returned fields if field metadata is unavailable', async () => {
  const client = createAzureClient(input, {
    fetcher: async url => {
      if (url.pathname.endsWith('/wiql')) return json({ workItems: [{ id: 1 }] });
      if (url.pathname.endsWith('/workitems/1')) return json(workItem(1));
      return json({}, 403);
    },
  });
  const { fields } = await client.details(1);
  assert.ok(fields.some(field => field.referenceName === 'System.Title' && field.value === 'Item 1'));
});

test('validates credentials input and preserves Azure authentication and throttling errors', async () => {
  assert.throws(() => connectionInput({ ...input, organization: 'sample-org/other' }), { code: 'invalid_connection' });
  assert.throws(() => connectionInput({ ...input, project: '..' }), { code: 'invalid_connection' });
  const forbidden = createAzureClient(input, { fetcher: async () => json({}, 403) });
  await assert.rejects(forbidden.validate(), { code: 'azure_access' });
  let calls = 0;
  const throttled = createAzureClient(input, {
    fetcher: async () => { calls++; return json({}, 429, { 'Retry-After': '15' }); },
  });
  await assert.rejects(throttled.validate(), { code: 'azure_throttled' });
  assert.equal(calls, 1);
});

test('encrypted PATs are bound to their owner and connection', () => {
  const key = randomBytes(32);
  const context = ['user_1', 'id-1', input.organization, input.project];
  const encrypted = sealPat(key, context, input.pat);
  assert.ok(!encrypted.includes(input.pat));
  assert.notEqual(encrypted, sealPat(key, context, input.pat));
  assert.equal(openPat(key, context, encrypted), input.pat);
  assert.throws(() => openPat(key, ['user_2', ...context.slice(1)], encrypted));
});

test('HTTP endpoints require identity, isolate connections, and expose no Azure writes', async () => {
  const rows = new Map();
  let nextConnection = 0;
  const store = {
    get: async owner => rows.get(owner),
    remove: async owner => rows.delete(owner),
    decrypt: (owner, row) => {
      assert.equal(rows.get(owner), row);
      return row.secret;
    },
    async save(owner, data) {
      const row = { connectionId: String(++nextConnection), organization: data.organization, project: data.project, secret: data.pat };
      rows.set(owner, row);
      return row;
    },
  };
  const handler = createAzureHandler({
    publishableKey: 'pk_test_example',
    authenticate: async request => request.headers.authorization,
    store,
    createClient: ({ pat }) => ({
      validate: async () => assert.equal(pat, input.pat),
      board: async () => ({ items: ['read-only snapshot'] }),
    }),
  });
  async function request(method, action, owner, body, connection) {
    const response = { headers: {}, setHeader(name, value) { this.headers[name] = value; },
      status(value) { this.code = value; return this; }, json(value) { this.body = value; } };
    await handler({ method, query: { action, connection }, body,
      headers: { authorization: owner, 'content-type': 'application/json' } }, response);
    assert.match(response.headers['Cache-Control'], /no-store/);
    return response;
  }
  assert.equal((await request('GET', 'connection')).code, 401);
  const connected = await request('PUT', 'connection', 'user_1', input);
  assert.deepEqual(connected.body, { connection: { id: '1', organization: input.organization, project: input.project } });
  assert.deepEqual((await request('GET', 'connection', 'user_2')).body, { connection: null });
  assert.equal((await request('GET', 'board', 'user_2', null, '1')).code, 409);
  assert.equal((await request('PATCH', 'board', 'user_1', null, '1')).code, 405);
  assert.equal((await request('GET', 'board', 'user_1', null, '1')).code, 200);
  await request('DELETE', 'connection', 'user_1');
  assert.equal((await request('GET', 'board', 'user_1', null, '1')).code, 409);
});
