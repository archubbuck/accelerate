import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PDFDocument } from 'pdf-lib';
import { questions } from '../server/questions.mjs';
import { trackQuestions } from '../server/track-questions.mjs';

const origin = process.env.PREVIEW_ORIGIN;
assert.ok(origin, 'Set PREVIEW_ORIGIN to the Preview deployment origin.');
const access = process.env.PREVIEW_ACCESS_COOKIE;
const keys = new Map([...questions, ...Object.values(trackQuestions).flat()].map(question => [question.id, question.correct]));

function learner(tenant) {
  let cookie;
  return async (action, { body, id, query, status = 200, pdf = false } = {}) => {
    const params = new URLSearchParams(query);
    if (id) params.set('id', id);
    const response = await fetch(`${origin}/api/v1/tenants/${tenant}/${action}${params.size ? `?${params}` : ''}`, {
      headers: {
        ...(access || cookie ? { cookie: [access, cookie].filter(Boolean).join('; ') } : {}),
        ...(body && { 'Content-Type': 'application/json', Origin: origin })
      },
      ...(body && { method: 'POST', body: JSON.stringify(body) })
    });
    assert.equal(response.status, status, `${tenant} ${action}: ${response.status} ${(await response.clone().text()).slice(0, 120)}`);
    const session = response.headers.getSetCookie().find(entry => entry.startsWith('exam_'));
    if (session) cookie = session.split(';')[0];
    if (pdf) {
      assert.match(response.headers.get('content-type') ?? '', /^application\/pdf/);
      const disposition = action === 'readiness-pdf'
        ? `${query?.format === 'download' ? 'attachment' : 'inline'}; filename="readiness-${query?.variant ?? 'certification'}-${id}.pdf"`
        : `attachment; filename="exam-report-${id}.pdf"`;
      assert.equal(response.headers.get('content-disposition'), disposition);
      assert.match(response.headers.get('cache-control') ?? '', /no-store/);
      return Buffer.from(await response.arrayBuffer());
    }
    return response.json();
  };
}

async function verify(tenant, count, minutes, grants) {
  const request = learner(tenant);
  const initial = await request('catalog');
  assert.deepEqual(initial.grants, grants);
  assert.equal(initial.tracks.length, 8);
  assert.equal(initial.tracks.filter(track => track.exam).length, 7);
  assert.equal(initial.tracks.filter(track => track.study).length, grants.includes('Basic') ? 8 : 7);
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
  await request('report-pdf', { id: exam.id, status: 404 });
  await request('report-email', { body: { id: exam.id }, status: 404 });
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
  const pdf = await request('report-pdf', { id: exam.id, pdf: true });
  const document = await PDFDocument.load(pdf);
  assert.match(document.getTitle() ?? '', /ISC2 Certified in Cybersecurity exam report/);
  assert.ok(document.getPageCount() > 1);
  await request('report-email-attachment', { id: exam.id, status: 404 });
  const email = await request('report-email', { body: { id: exam.id, recipient: 'ignored@example.invalid' } });
  assert.deepEqual(email, {
    status: 'captured', recipient: `learner@${tenant}.example.invalid`, filename: `exam-report-${exam.id}.pdf`
  });
  assert.deepEqual(await request('report-email', { body: { id: exam.id } }), email);
  const attachment = await request('report-email-attachment', { id: exam.id, pdf: true });
  assert.deepEqual(attachment, pdf);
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
  const analytics = await request('progress');
  assert.equal(analytics.all.completed, 1);
  assert.equal(analytics.byTrack['isc2-cc'].correct, count);
  assert.equal(analytics.all.domains.reduce((sum, domain) => sum + domain.correct, 0), count);
  await request('start', { body: { mode: 'exam', track: 'comptia-network' }, status: 403 });
  const basic = grants.includes('Basic');
  await request('start', { body: { mode: 'study', track: 'comptia-network', count: 1 }, status: basic ? 200 : 403 });
  const initialReadiness = await request('readiness');
  assert.equal(initialReadiness.eligible, basic);
  assert.equal(initialReadiness.reports.length, 0);
  for (let attempt = 1; attempt <= initialReadiness.required; attempt++) {
    let sample = await request('start', { body: { mode: 'exam', track: 'comptia-cloud' } });
    assert.equal(sample.count, 5);
    for (let i = 0; i < sample.count; i++) {
      sample = await change(sample, 'answer', keys.get(sample.question.id));
      if (i + 1 < sample.count) sample = await change(sample, 'move', i + 1);
    }
    sample = await change(sample, 'submit');
    assert.equal(sample.score, 5);
    const readiness = await request('readiness');
    assert.equal(readiness.counts.find(item => item.track === 'comptia-cloud').count, attempt);
    assert.equal(readiness.reports.length, basic && attempt === initialReadiness.required ? 1 : 0);
    if (readiness.reports.length) {
      assert.equal(readiness.reports[0].track, 'comptia-cloud');
      assert.equal(readiness.reports[0].snapshot.average, 100);
    }
  }
  const dashboard = await request('progress');
  assert.equal(dashboard.byTrack['comptia-cloud'].completed, initialReadiness.required);
  assert.equal(dashboard.byTrack['isc2-cc'].completed, 1);
  assert.equal(dashboard.all.completed, initialReadiness.required + 1);
  console.log(`${tenant}: ${count} questions, ${minutes} minutes, study/reveal, resume, scored review, catalog, progress, readiness, PDF and email capture verified`);
  const [report] = (await request('readiness')).reports;
  if (report) {
    assert.equal(report.snapshot.questions, 15);
    assert.equal(report.snapshot.trend, 'Stable');
    assert.equal(report.snapshot.global.all.attemptCount, 4);
    assert.equal(report.snapshot.global.recent.questions, count + 15);
    const inline = await request('readiness-pdf', { id: report.id, pdf: true });
    const download = await request('readiness-pdf', { id: report.id, query: { variant: 'recent', format: 'download' }, pdf: true });
    assert.equal((await PDFDocument.load(inline)).getTitle(), 'CompTIA Cloud+ readiness report');
    assert.equal((await PDFDocument.load(download)).getTitle(), 'All certifications readiness report');
  }
  return { request, id: exam.id, question: exam.review[0].id, reportId: report?.id };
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
await trial.request('readiness-pdf', { id: basic.reportId, status: 404 });
const anotherBasicReadinessLearner = learner('basic-lab');
await anotherBasicReadinessLearner('session', { body: {} });
await anotherBasicReadinessLearner('readiness-pdf', { id: basic.reportId, query: { variant: 'recent' }, status: 404 });
await trial.request('report-pdf', { id: basic.id, status: 404 });
await basic.request('report-email', { body: { id: trial.id }, status: 404 });
await basic.request('report-email-attachment', { id: trial.id, status: 404 });
const anotherTrialLearner = learner('trial-lab');
await anotherTrialLearner('session', { body: {} });
await anotherTrialLearner('attempt', { id: trial.id, status: 404 });
assert.equal((await anotherTrialLearner('progress')).all.completed, 0);
assert.equal((await anotherTrialLearner('readiness')).reports.length, 0);
console.log('Cross-tenant and same-tenant cross-learner reads rejected');

const anonymous = learner('trial-lab');
await anonymous('support-tickets', { status: 401 });
await anonymous('support-context', { status: 401 });

const draft = {
  subject: 'Preview support request', category: 'exam', priority: 'medium',
  description: 'Synthetic request to verify ticket ownership.', submissionKey: randomUUID()
};
await anonymous('support-tickets', { body: draft, status: 401 });
for (const { request } of [trial, basic]) {
  assert.deepEqual(await request('support-tickets'), []);
  await request('support-tickets', { body: { ...draft, subject: '  ' }, status: 400 });
}

const examContext = { type: 'exam', id: trial.id, question: trial.question };
const readinessContext = { type: 'readiness', id: basic.reportId };
assert.ok(readinessContext.id, 'The Basic tenant has a readiness report to link');
const trialOptions = await trial.request('support-context');
assert.ok(trialOptions.attempts.some(item => item.id === examContext.id));
assert.ok(!trialOptions.attempts.some(item => item.id === basic.id));
assert.deepEqual(trialOptions.reports, []);
assert.ok((await basic.request('support-context')).reports.some(item => item.id === readinessContext.id));
assert.deepEqual(await anotherTrialLearner('support-context'), { attempts: [], reports: [] });
const questionLink = { id: trial.id, query: { type: 'exam', question: trial.question } };
const prefill = (await trial.request('support-context', questionLink)).prefill;
assert.equal(prefill.questionNumber, 1);
assert.equal(prefill.question, trial.question);
await basic.request('support-context', { ...questionLink, status: 404 });
await anotherTrialLearner('support-context', { ...questionLink, status: 404 });
const reportLink = { id: basic.reportId, query: { type: 'readiness' } };
assert.equal((await basic.request('support-context', reportLink)).prefill.id, basic.reportId);
await trial.request('support-context', { ...reportLink, status: 404 });

const examDraft = { ...draft, context: examContext };
const [examTicket, retry] = await Promise.all([
  trial.request('support-tickets', { body: examDraft }),
  trial.request('support-tickets', { body: examDraft })
]);
assert.deepEqual(retry, examTicket);
assert.equal(examTicket.context.questionNumber, 1);
assert.equal(examTicket.status, 'open');
assert.match(examTicket.reference, /^SUP-\d+$/);
await trial.request('support-tickets', { body: { ...examDraft, priority: 'high' }, status: 409 });
const reportTicket = await basic.request('support-tickets', { body: { ...draft, context: readinessContext } });
const plainTicket = await trial.request('support-tickets', {
  body: { ...draft, subject: 'Request without context', submissionKey: randomUUID() }
});
assert.equal(plainTicket.context, null);
for (const [tenant, owner, other, ticket, context] of [
  ['trial-lab', trial, basic, examTicket, examContext],
  ['basic-lab', basic, trial, reportTicket, readinessContext]
]) {
  const id = ticket.id;
  const detail = await owner.request('support-ticket', { id });
  assert.deepEqual(detail, ticket);
  assert.equal(detail.description, draft.description);
  assert.equal(detail.context.type, context.type);
  assert.equal(detail.context.id, context.id);
  const page = await fetch(`${origin}/t/${tenant}/support/${id}`, { headers });
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<exam-root>/);
  await other.request('support-ticket', { id, status: 404 });
  await other.request('support-tickets', { body: { ...draft, context, submissionKey: randomUUID() }, status: 404 });
}
assert.deepEqual((await trial.request('support-tickets')).map(item => item.id), [plainTicket.id, examTicket.id]);
assert.deepEqual((await basic.request('support-tickets')).map(item => item.id), [reportTicket.id]);
assert.deepEqual(await anotherTrialLearner('support-tickets'), []);
await anotherTrialLearner('support-ticket', { id: examTicket.id, status: 404 });
await anotherTrialLearner('support-tickets', { body: examDraft, status: 404 });
await anonymous('support-ticket', { id: examTicket.id, status: 401 });
console.log('Support tickets verified with both context types, retry deduplication, direct links, and learner and tenant isolation');
