import test from 'node:test';
import assert from 'node:assert/strict';
import { baseBank, mergeBank, validateQuestion, managedBank, managedCatalog, questionManagement, restrictCounts } from '../server/question-management.mjs';
import { catalogFor, policyFor, tenants } from '../server/catalog.mjs';
import { present, score } from '../server/attempts.mjs';

const actor = 'b90a1eae-5555-4444-8888-8a0000000001';
const track = 'comptia-network', tier = 'free';
const base = baseBank(track, tier);
const sample = { domain: base[0].domain, difficulty: 'medium', prompt: 'Which record resolves a host name?', options: ['A record', 'MX record'], correct: 0 };
function fakeDatabase() {
  const data = new Map(), audit = [];
  return { audit, tenant(tenant) { return { async query(sql, args = []) {
    if (sql.includes('pg_advisory')) return { rows: [] };
    if (sql.includes('SELECT id, content')) return { rows: [...data.values()].filter(r => r.tenant === tenant && r.track === args[0] && r.tier === args[1]) };
    if (sql.includes('SELECT track, tier')) return { rows: [...data.values()].filter(r => r.tenant === tenant) };
    if (sql.includes('INSERT INTO simulator_question_override')) {
      assert.equal(args[0], tenant);
      const [t, track, tier, id, content, archived, revision] = args;
      data.set([t, track, tier, id].join('/'), { tenant: t, track, tier, id, content: JSON.parse(content), archived, revision });
      return { rows: [] };
    }
    if (sql.includes('INSERT INTO simulator_question_audit')) { assert.equal(args[0], tenant); audit.push(args); return { rows: [] }; }
    if (sql.includes('SELECT operation, actor')) return { rows: audit.filter(a => a[0] === tenant && a[1] === args[0] && a[2] === args[1] && a[3] === args[2]).map(a => ({actor:a[4], operation:a[5]})) };
    throw new Error(sql);
  } }; } };
}

test('question validation requires distinct choices, valid domain and exactly one correct index', () => {
  assert.equal(validateQuestion(sample, [sample.domain]).correct, 0);
  for (const patch of [{ correct: [0,1] }, { correct: -1 }, { options: ['same','Same'] }, { domain: 'invalid' }, { prompt: ' ' }]) {
    assert.throws(() => validateQuestion({ ...sample, ...patch }, [sample.domain]), { status: 400 });
  }
});

test('tenant overlays are isolated, revision-checked and do not modify historical snapshots', async () => {
  const db = fakeDatabase(), fieldstone = db.tenant('trial-lab'), northline = db.tenant('basic-lab');
  const query = { track, tier };
  const change = (body, client = fieldstone, tenant = 'trial-lab') => questionManagement(client, tenant, actor, query, { ...query, ...body });
  const create = await change({ operation: 'create', ...sample });
  const edited = await change({ operation: 'edit', ...sample, id: base[0].id, revision: 0 });
  assert.equal(edited.item.revision, 1);
  assert.equal((await managedBank(fieldstone, track, tier)).length, base.length + 1);
  assert.equal((await managedBank(northline, track, tier)).length, base.length);
  assert.equal((await managedBank(northline, track, tier))[0].prompt, base[0].prompt);
  await assert.rejects(change({ operation: 'edit', ...sample, id: base[0].id, revision: 0 }), { status: 409 });
  await assert.rejects(change({ operation: 'archive', id: create.item.id, revision: 1 }, northline, 'basic-lab'), { status: 404 });
  await change({ operation: 'archive', id: base[0].id, revision: 1 });
  assert.ok(!(await managedBank(fieldstone, track, tier)).some(q => q.id === base[0].id));
  assert.equal((await questionManagement(fieldstone, 'trial-lab', actor, { ...query, id: base[0].id })).audit.length, 2);
  await change({ operation: 'restore', id: base[0].id, revision: 2 });
  assert.ok((await managedBank(fieldstone, track, tier)).some(q => q.id === base[0].id));
  assert.equal(db.audit.length, 4);
  const attempt = { id:'snapshot', mode:'exam', track, status:'submitted', cursor:0, questions:[base[0]], answers:{[base[0].id]:base[0].correct}, revealed:[], flags:[] };
  assert.equal(score(attempt), 1);
  assert.equal(present(attempt).question.prompt, base[0].prompt);
});

test('archive count limits new attempts without changing entitlement policy', async () => {
  const db = fakeDatabase(), client = db.tenant('basic-lab');
  await questionManagement(client, 'basic-lab', actor, {}, { track, tier, operation:'archive', id:base[0].id, revision:0 });
  const catalog = await managedCatalog(client, catalogFor(policyFor(tenants['basic-lab'])));
  const result = catalog.find(t => t.id === track);
  assert.equal(result.studyLimit, base.length - 1);
  assert.equal(result.exam, false);
  assert.deepEqual(restrictCounts({ exam:true, study:true, examCount:4, studyLimit:3 }, 0), { exam:false, study:false, examCount:0, studyLimit:0 });
  assert.equal(mergeBank(base, [])[0].revision, 0);
});
