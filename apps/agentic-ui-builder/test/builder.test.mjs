import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseModelReply, parsePage, serializePage } from '../shared/page.ts';
import { createPageGenerator, openAiProvider } from '../server/generate.ts';
import { readActivePage, readPages, savePage, setActivePage } from '../src/page-library.ts';

const page = {
  version: 1,
  title: 'Delivery tracker',
  sections: [{
    columns: 2,
    blocks: [
      { type: 'metric', label: 'Open issues', value: '12' },
      { type: 'table', title: 'Milestones', columns: ['Milestone', 'Status'], rows: [['Alpha', 'Ready']] },
    ],
  }],
};

const modelReply = (title = page.title) => `reply: Updated the tracker.
page:
${serializePage({ ...page, title }).trimEnd().split('\n').map(line => '  ' + line).join('\n')}
`;

function memoryStorage() {
  const data = new Map();
  return {
    get length() { return data.size; },
    key: index => [...data.keys()][index] ?? null,
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key),
  };
}

test('stores canonical YAML using only the component catalog', () => {
  assert.deepEqual(parsePage(serializePage(page)), page);
  assert.deepEqual(parsePage(parseModelReply(modelReply()).yaml), page);
  assert.throws(() => serializePage({ ...page, html: '<script>alert(1)</script>' }));
  assert.throws(() => serializePage({
    ...page,
    sections: [{ columns: 1, blocks: [{ type: 'iframe', src: 'https://example.com' }] }],
  }));
  assert.throws(() => parsePage(serializePage(page) + 'sections: []\n'));
});

test('rejects malformed table rows, YAML aliases, tags, and oversized definitions', () => {
  assert.throws(() => serializePage({
    ...page,
    sections: [{ columns: 1, blocks: [{ type: 'table', title: 'Table', columns: ['A', 'B'], rows: [['1']] }] }],
  }));
  assert.throws(() => parseModelReply('reply: &text Hello\npage: *text'));
  assert.throws(() => parseModelReply('reply: !!danger value\npage: null'));
  assert.throws(() => parseModelReply(' '.repeat(40_000)));
});

test('passes current YAML and conversation to the model and repairs one invalid response', async () => {
  const requests = [];
  const generate = createPageGenerator({
    async generate(request) {
      requests.push(request);
      return { content: requests.length === 1 ? 'invalid' : modelReply('Summer tracker') };
    },
  }, 'configured-model');
  const input = {
    prompt: 'Rename to Summer tracker',
    currentYaml: serializePage(page),
    history: [{ role: 'user', content: 'Build a delivery tracker' }],
  };
  const result = await generate(input);
  assert.equal(requests.length, 2);
  assert.equal(requests[0].model, 'configured-model');
  assert.deepEqual(JSON.parse(requests[0].messages[1].content), input);
  assert.match(requests[1].messages[0].content, /failed validation/);
  assert.equal(parsePage(result.yaml).title, 'Summer tracker');
  await assert.rejects(generate({ ...input, currentYaml: 'title: invalid' }));
  assert.equal(requests.length, 2);
});

test('can respond in chat without replacing the page', async () => {
  const generate = createPageGenerator({
    async generate() { return { content: 'reply: What dates should the report cover?\npage: null' }; },
  }, 'configured-model');
  assert.deepEqual(await generate({ prompt: 'Change the report', currentYaml: serializePage(page), history: [] }), {
    reply: 'What dates should the report cover?',
    yaml: null,
  });
});

test('OpenAI adapter sends messages to Responses and extracts assistant text', async () => {
  const provider = openAiProvider('test-key', async (url, request) => {
    assert.equal(url, 'https://api.openai.com/v1/responses');
    assert.equal(request.headers.Authorization, 'Bearer test-key');
    const body = JSON.parse(request.body);
    assert.equal(body.store, false);
    assert.deepEqual(body.input, [{ type: 'message', role: 'user', content: 'Build a tracker' }]);
    return Response.json({ status: 'completed', output: [
      { type: 'reasoning' },
      { type: 'message', content: [{ type: 'output_text', text: modelReply() }] },
    ] });
  });
  assert.equal((await provider.generate({ model: 'test', messages: [{ role: 'user', content: 'Build a tracker' }] })).content, modelReply());
});

test('reopens page definitions and conversations and skips invalid storage entries', () => {
  const storage = memoryStorage();
  const first = {
    id: 'c6fe6c44-b554-4412-add1-a6eee21dfd39',
    title: page.title,
    yaml: serializePage(page),
    messages: [{ role: 'user', content: 'Build a tracker' }],
    updatedAt: 1,
  };
  const second = {
    ...first,
    id: 'a0f4cd04-658e-43f1-aa7b-a81dc477bf5e',
    updatedAt: 2,
  };
  savePage(storage, first);
  savePage(storage, second);
  savePage(storage, { ...first, id: crypto.randomUUID(), yaml: 'broken' });
  setActivePage(storage, first.id);
  assert.equal(readActivePage(storage), first.id);
  assert.deepEqual(readPages(storage), [second, first]);
  savePage(storage, { ...first, yaml: serializePage({ ...page, title: 'Edited tracker' }), updatedAt: 3 });
  assert.deepEqual(readPages(storage).map(entry => entry.title), ['Edited tracker', page.title]);
  setActivePage(storage, null);
  assert.equal(readActivePage(storage), null);
});

test('Vercel function rejects invalid methods, media types, and payloads', async () => {
  const { default: handler } = await import('../api/generate.ts');
  const url = 'https://example.com/api/generate';
  const post = body => new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  });
  assert.equal((await handler.fetch(new Request(url))).status, 405);
  assert.equal((await handler.fetch(new Request(url, { method: 'POST', body: 'plain text' }))).status, 415);
  assert.equal((await handler.fetch(post('invalid JSON'))).status, 400);
  assert.equal((await handler.fetch(post('{}'))).status, 400);
  assert.equal((await handler.fetch(post(' '.repeat(256 * 1024 + 1)))).status, 413);
});

test('reports Vercel team verification requirements without retrying the model', async t => {
  const { handleGeneration } = await import('../server/handle-generation.ts');
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json({
    error: { code: 'customer_verification_required' },
  }, { status: 403 }));
  t.mock.method(console, 'error', () => {});
  const result = await handleGeneration({ prompt: 'Build a tracker', currentYaml: null, history: [] }, 'test-token', {});
  assert.equal(result.status, 503);
  assert.match((await result.json()).error, /customer verification/);
  assert.equal(fetchMock.mock.callCount(), 1);
});
