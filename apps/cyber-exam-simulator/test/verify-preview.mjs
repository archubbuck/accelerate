import assert from 'node:assert/strict';
import { questions } from '../server/questions.mjs';

const origin = process.env.PREVIEW_ORIGIN;
assert.ok(origin, 'Set PREVIEW_ORIGIN to the Preview deployment origin.');
const access = process.env.PREVIEW_ACCESS_COOKIE;
const keys = new Map(questions.map(question => [question.id, question.correct]));

function learner(tenant) {
  let cookie;
  return async (action, { body, id, status = 200 } = {}) => {
    const response = await fetch(`${origin}/api/v1/tenants/${tenant}/${action}${id ? `?id=${id}` : ''}`, {
      headers: {
        ...(access || cookie ? { cookie: [access, cookie].filter(Boolean).join('; ') } : {}),
        ...(body && { 'Content-Type': 'application/json', Origin: origin })
      },
      ...(body && { method: 'POST', body: JSON.stringify(body) })
    });
    assert.equal(response.status, status, `${tenant} ${action}: ${response.status} ${(await response.clone().text()).slice(0, 120)}`);
    const session = response.headers.getSetCookie().find(entry => entry.startsWith('exam_'));
    if (session) cookie = session.split(';')[0];
    return response.json();
  };
}

async function verify(tenant, count, minutes, grants) {
  const request = learner(tenant);
  const initial = await request('catalog');
  assert.deepEqual(initial.grants, grants);
  assert.equal(initial.policy.examCount, count);
  assert.equal(initial.policy.examMinutes, minutes);
  assert.equal(initial.policy.studyLimit, count);
  await request('history', { status: 401 });
  await request('session', { body: {} });
  const change = (attempt, operation, value, status) =>
    request('attempt', { body: { id: attempt.id, revision: attempt.revision, operation, value }, status });
  await request('start', { body: { mode: 'study', count: count + 1 }, status: 400 });
  let study = await request('start', { body: { mode: 'study', count: 2 } });
  assert.equal(study.count, 2);
  assert.equal(study.question.correct, undefined);
  study = await change(study, 'reveal');
  assert.equal(study.question.correct, keys.get(study.question.id));
  assert.equal((await request('history')).length, 0);

  const started = Date.now();
  let exam = await request('start', { body: { mode: 'exam' } });
  assert.equal(exam.count, count);
  assert.ok(Math.abs(Date.parse(exam.deadline) - started - minutes * 60_000) < 20_000);
  assert.equal(exam.question.correct, undefined);
  await change(exam, 'submit', undefined, 400);
  const stale = exam;
  exam = await change(exam, 'flag');
  assert.deepEqual(exam.flagged, [0]);
  await change(stale, 'answer', 0, 409);
  const correct = keys.get(exam.question.id);
  exam = await change(exam, 'answer', (correct + 1) % 4);
  await change(exam, 'answer', correct, 400);
  exam = await change(exam, 'change-answer', correct);
  assert.equal(exam.question.selected, correct);
  exam = await change(exam, 'move', 1);
  const resumed = await request('start', { body: { mode: 'exam' } });
  assert.deepEqual(resumed, exam);
  assert.equal((await request('attempt', { id: exam.id })).deadline, exam.deadline);

  for (let index = 1; index < count; index++) {
    assert.equal(exam.question.correct, undefined);
    exam = await change(exam, 'answer', keys.get(exam.question.id));
    if (index + 1 < count) exam = await change(exam, 'move', index + 1);
  }
  const beforeSubmit = exam;
  exam = await change(exam, 'submit');
  assert.equal(exam.status, 'submitted');
  assert.equal(exam.score, count);
  assert.equal(exam.review.length, count);
  assert.deepEqual(await change(beforeSubmit, 'submit'), exam);
  assert.equal((await request('history')).length, 1);

  const original = await request('start', { body: { mode: 'exam' } });
  const replaced = await request('start', { body: { mode: 'exam', replaceId: original.id } });
  assert.notEqual(original.id, replaced.id);
  const abandoned = await request('attempt', { id: original.id });
  assert.equal(abandoned.status, 'abandoned');
  assert.equal(abandoned.score, null);
  const retried = await request('start', { body: { mode: 'exam', replaceId: original.id } });
  assert.equal(retried.id, replaced.id);
  const ended = await change(replaced, 'abandon');
  assert.equal(ended.score, null);
  assert.equal((await request('history')).length, 3);
  console.log(`${tenant}: ${count} questions, ${minutes} minutes, study/reveal, resume, scored review and abandonment verified`);
  return { request, id: exam.id };
}

const headers = access ? { cookie: access } : {};
for (const path of ['/', '/t/trial-lab', '/t/basic-lab']) {
  const response = await fetch(origin + path, { headers });
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.ok(html.includes('<exam-root>'));
  if (path === '/') {
    const bundle = html.match(/src="(main-[^"]+\.js)"/)?.[1];
    assert.ok(bundle, 'Angular browser bundle exists');
    assert.equal((await fetch(`${origin}/${bundle}`, { headers })).status, 200);
  }
}
const health = await fetch(origin + '/api/health', { headers });
assert.equal(health.status, 200);
assert.deepEqual(await health.json(), { status: 'ok' });

const [trial, basic] = await Promise.all([
  verify('trial-lab', 10, 20, ['Trial']),
  verify('basic-lab', 100, 120, ['Trial', 'Basic'])
]);
await trial.request('attempt', { id: basic.id, status: 404 });
await basic.request('attempt', { id: trial.id, status: 404 });
const anotherTrialLearner = learner('trial-lab');
await anotherTrialLearner('session', { body: {} });
await anotherTrialLearner('attempt', { id: trial.id, status: 404 });
console.log('Cross-tenant and same-tenant cross-learner reads rejected');
