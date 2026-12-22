import { randomUUID } from 'node:crypto';
import { questions } from './questions.mjs';
import { sampleBank, subscriptionBank, subscriptionTracks } from './exam-content.mjs';
import { tracks } from './catalog.mjs';
import { RequestError } from './attempts.mjs';

export function baseBank(track, tier) {
  return tier === 'subscription' ? subscriptionBank(track, true) : track === 'isc2-cc' ? questions : sampleBank(track);
}
function checkBank(track, tier) {
  if (typeof track !== 'string' || !Object.hasOwn(tracks, track) ||
      !['free', 'subscription'].includes(tier) || (tier === 'subscription' && !subscriptionTracks.includes(track))) {
    throw new RequestError(400, 'Choose an available certification and question bank.');
  }
}
export function mergeBank(base, overrides) {
  const bank = new Map(base.map(item => [item.id, { difficulty: '', objective: '', ...item, certificationObjective: item.objective ?? '', archived: false, revision: 0 }]));
  for (const row of overrides) bank.set(row.id, { ...row.content, id: row.id, archived: row.archived, revision: row.revision });
  return [...bank.values()];
}
async function bank(client, track, tier) {
  checkBank(track, tier);
  const { rows } = await client.query('SELECT id, content, archived, revision FROM simulator_question_override WHERE track = $1 AND tier = $2', [track, tier]);
  return mergeBank(baseBank(track, tier), rows);
}
export async function managedBank(client, track, tier) {
  return (await bank(client, track, tier)).filter(item => !item.archived);
}
export function restrictCounts(rules, count) {
  return { ...rules, exam: rules.exam && count > 0, study: rules.study && count > 0,
    examCount: Math.min(rules.examCount, count), studyLimit: Math.min(rules.studyLimit, count) };
}
export async function managedCatalog(client, catalog) {
  const { rows } = await client.query('SELECT track, tier, id, content, archived, revision FROM simulator_question_override');
  return catalog.map(track => {
    const count = tier => mergeBank(baseBank(track.id, tier), rows.filter(r => r.track === track.id && r.tier === tier)).filter(q => !q.archived).length;
    return { ...restrictCounts(track, count('free')), ...(track.subscription && { subscription: restrictCounts(track.subscription, count('subscription')) }) };
  });
}
function field(value, label, max, required = false) {
  if (typeof value !== 'string' || value.trim().length > max || (required && !value.trim())) throw new RequestError(400, 'Check ' + label + '.');
  return value.trim();
}
export function validateQuestion(body, domains) {
  const domain = field(body.domain, 'domain', 200, true);
  if (!domains.includes(domain)) throw new RequestError(400, 'Choose a domain for this certification.');
  if (!['easy', 'medium', 'hard', ''].includes(body.difficulty)) throw new RequestError(400, 'Choose a difficulty.');
  if (!Array.isArray(body.options) || body.options.length < 2 || body.options.length > 6) throw new RequestError(400, 'Enter two to six answer choices.');
  const options = body.options.map(option => field(option, 'answer choice', 1000, true));
  if (new Set(options.map(option => option.toLowerCase())).size !== options.length) throw new RequestError(400, 'Answer choices must be distinct.');
  if (!Number.isInteger(body.correct) || body.correct < 0 || body.correct >= options.length) throw new RequestError(400, 'Select the correct answer.');
  return { domain, difficulty: body.difficulty, prompt: field(body.prompt, 'question text', 6000, true), options, correct: body.correct,
    certificationObjective: field(body.certificationObjective ?? '', 'certification objective', 500),
    objective: field(body.objective ?? '', 'objective', 2000),
    explanation: field(body.explanation ?? '', 'explanation', 6000), reference: field(body.reference ?? '', 'reference', 1000) };
}
export async function questionManagement(client, tenant, actor, query, body) {
  const track = body?.track ?? query.track ?? 'isc2-cc';
  const tier = body?.tier ?? query.tier ?? 'free';
  checkBank(track, tier);
  const domains = [...new Set(baseBank(track, tier).map(q => q.domain))].sort();
  if (!body) {
    const all = await bank(client, track, tier);
    if (query.id) {
      const item = all.find(q => q.id === query.id);
      if (!item) throw new RequestError(404, 'Question unavailable.');
      const { rows: audit } = await client.query('SELECT operation, actor, created_at FROM simulator_question_audit WHERE track = $1 AND tier = $2 AND question_id = $3 ORDER BY id DESC LIMIT 30', [track, tier, item.id]);
      return { item, audit };
    }
    return { items: all, domains, tracks: Object.entries(tracks).map(([id, value]) => ({ id, name: value.name, subscription: subscriptionTracks.includes(id) })) };
  }
  if (!['create', 'edit', 'archive', 'restore'].includes(body.operation)) throw new RequestError(400, 'Choose a question action.');
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [tenant + ':questions:' + track + ':' + tier]);
  const all = await bank(client, track, tier);
  const create = body.operation === 'create';
  const id = create ? 'custom-' + randomUUID() : body.id;
  const previous = all.find(item => item.id === id);
  if (!create && !previous) throw new RequestError(404, 'Question unavailable.');
  if (!create && previous.revision !== body.revision) throw new RequestError(409, 'This question changed. Reopen it before saving.');
  const archived = body.operation === 'archive' || (body.operation === 'edit' && previous.archived);
  if (body.operation === 'archive' && previous.archived || body.operation === 'restore' && !previous.archived) throw new RequestError(409, 'This question is already in that state.');
  const content = ['create', 'edit'].includes(body.operation) ? validateQuestion(body, domains) : previous;
  const revision = (previous?.revision ?? 0) + 1;
  const item = { ...content, id, archived, revision };
  await client.query(`INSERT INTO simulator_question_override (tenant, track, tier, id, content, archived, revision)
    VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (tenant,track,tier,id) DO UPDATE SET content = EXCLUDED.content, archived = EXCLUDED.archived, revision = EXCLUDED.revision`,
    [tenant, track, tier, id, JSON.stringify(item), archived, revision]);
  await client.query(`INSERT INTO simulator_question_audit (tenant, track, tier, question_id, actor, operation, before_content, after_content)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [tenant, track, tier, id, actor, body.operation, previous ? JSON.stringify(previous) : null, JSON.stringify(item)]);
  return { item };
}
