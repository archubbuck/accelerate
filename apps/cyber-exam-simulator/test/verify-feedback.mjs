import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

assert.ok(process.env.PREVIEW_ORIGIN, 'Set PREVIEW_ORIGIN to the deployment origin.');
const origin = new URL(process.env.PREVIEW_ORIGIN).origin;
const access = process.env.PREVIEW_ACCESS_COOKIE;
const feedbackPath = tenant => `/api/v1/tenants/${tenant}/feedback`;

async function request(path, { cookie, body, status = 200 } = {}) {
  const cookies = [access, cookie].filter(Boolean).join('; ');
  const response = await fetch(origin + path, {
    redirect: 'manual',
    headers: {
      ...(cookies && { cookie: cookies }),
      ...(body && { Origin: origin, 'Content-Type': 'application/json' })
    },
    ...(body && { method: 'POST', body: JSON.stringify(body) })
  });
  assert.equal(response.status, status, path);
  return response;
}

async function learner(tenant) {
  const base = `/api/v1/tenants/${tenant}`;
  const session = await request(`${base}/session`, { body: {} });
  const cookie = session.headers.getSetCookie().find(value => value.startsWith('exam_'))?.split(';')[0];
  assert.ok(cookie, 'Synthetic learner cookie issued');
  const send = async (action, options) => {
    const response = await request(`${base}/${action}`, { cookie, ...options });
    assert.match(response.headers.get('cache-control') ?? '', /no-store/);
    return response.json();
  };
  return { cookie, send };
}

async function scoredExam({ send }) {
  let exam = await send('start', { body: { mode: 'exam', track: 'comptia-cloud' } });
  const change = (operation, value) => send('attempt', {
    body: { id: exam.id, revision: exam.revision, operation, value }
  });
  for (let index = 0; index < exam.count; index++) {
    exam = await change('answer', 0);
    if (index + 1 < exam.count) exam = await change('move', index + 1);
  }
  exam = await change('submit');
  assert.equal(exam.status, 'submitted');
  return exam.id;
}

for (const tenant of ['trial-lab', 'basic-lab']) {
  const deepLink = await request(`/t/${tenant}/feedback`);
  assert.match(await deepLink.text(), /<exam-root>/);
  await request(feedbackPath(tenant), { status: 401 });
}
assert.deepEqual(await (await request('/api/health')).json(), { status: 'ok' });
const [trial, basic, anotherTrial, anotherBasic] = await Promise.all([
  learner('trial-lab'), learner('basic-lab'), learner('trial-lab'), learner('basic-lab')
]);
const [trialExam, basicExam] = await Promise.all([scoredExam(trial), scoredExam(basic)]);
const report = {
  type: 'exam', comment: 'Synthetic Preview verification exam feedback', submissionKey: randomUUID(), attemptId: trialExam
};
const platform = { type: 'platform', rating: 4, recommendation: 0, submissionKey: randomUUID() };
assert.deepEqual((await trial.send('feedback')).exams.map(exam => exam.id), [trialExam]);
assert.deepEqual((await basic.send('feedback')).exams.map(exam => exam.id), [basicExam]);
await basic.send('feedback', { body: report, status: 404 });
await anotherTrial.send('feedback', { body: report, status: 404 });
await trial.send('feedback', { body: { ...report, attemptId: basicExam }, status: 404 });
await trial.send('feedback', { body: { ...platform, rating: 0 }, status: 400 });
await trial.send('feedback', { body: { ...report, comment: '  ' }, status: 400 });
const active = await trial.send('start', { body: { mode: 'exam' } });
await trial.send('feedback', { body: { ...report, attemptId: active.id }, status: 404 });
const [created, replay] = await Promise.all([
  trial.send('feedback', { body: report }),
  trial.send('feedback', { body: report })
]);
assert.deepEqual(replay, created);
assert.equal(created.exam.id, trialExam);
await trial.send('feedback', { body: { ...report, comment: 'Changed feedback' }, status: 409 });
const recommendation = await trial.send('feedback', { body: platform });
assert.equal(recommendation.recommendation, 0);
const otherFeedback = await basic.send('feedback', { body: { ...report, attemptId: basicExam } });
assert.notEqual(otherFeedback.id, created.id);
assert.deepEqual((await trial.send('feedback')).items, [recommendation, created]);
assert.deepEqual((await basic.send('feedback')).items, [otherFeedback]);
assert.deepEqual(await anotherTrial.send('feedback'), { items: [], before: null, exams: [], reports: [] });
const detailPath = `feedback?id=${created.id}`;
assert.deepEqual(await trial.send(detailPath), created);
await anotherTrial.send(detailPath, { status: 404 });
await basic.send(detailPath, { status: 404 });
await request(`${feedbackPath('trial-lab')}?id=${created.id}`, { status: 401 });
assert.match(await (await request(`/t/trial-lab/feedback/${created.id}`)).text(), /<exam-root>/);
const [scoredOption] = (await trial.send('feedback')).exams;
assert.equal(scoredOption.count, 5);
assert.ok(Number.isInteger(scoredOption.score));
assert.equal(Object.hasOwn(scoredOption, 'questions'), false);
assert.equal(Object.hasOwn(scoredOption, 'answers'), false);
await request(feedbackPath('basic-lab'), { cookie: trial.cookie, status: 401 });
await request(feedbackPath('trial-lab'), { cookie: basic.cookie, status: 401 });
await trial.send('attempt', { body: { id: active.id, revision: active.revision, operation: 'abandon' } });

for (let index = 0; index < 19; index++) {
  await trial.send('feedback', { body: { ...platform, submissionKey: randomUUID() } });
}
const page = await trial.send('feedback');
assert.equal(page.items.length, 20);
assert.ok(page.before);
assert.deepEqual((await trial.send(`feedback?before=${page.before}`)).items, [created]);
assert.deepEqual((await basic.send(`feedback?before=${page.before}`)).items, []);
console.log('Verified feedback deep links, scoped history and scored exam links, retry deduplication, and pagination.');

const scoredAttempt = await trial.send(`attempt?id=${trialExam}`);
const questionFeedback = {
  type: 'question', comment: 'Synthetic review question feedback', submissionKey: randomUUID(),
  attemptId: trialExam, questionId: scoredAttempt.review[1].id
};
await trial.send('feedback', { body: { ...questionFeedback, questionId: null }, status: 400 });
await trial.send('feedback', { body: { ...questionFeedback, questionId: 'absent-from-this-exam' }, status: 404 });
await anotherTrial.send('feedback', { body: questionFeedback, status: 404 });
await basic.send('feedback', { body: questionFeedback, status: 404 });
const linkedQuestion = await trial.send('feedback', { body: questionFeedback });
assert.deepEqual(linkedQuestion.question, { id: scoredAttempt.review[1].id, position: 2 });
assert.deepEqual(await trial.send('feedback', { body: questionFeedback }), linkedQuestion);
await trial.send('feedback', { body: { ...questionFeedback, questionId: scoredAttempt.review[0].id }, status: 409 });

const { required } = await basic.send('readiness');
for (let attempt = 1; attempt < required; attempt++) await scoredExam(basic);
const { reports: [readinessReport] } = await basic.send('readiness');
assert.ok(readinessReport, 'A qualifying readiness report was generated');
assert.ok((await basic.send('feedback')).reports.some(report => report.id === readinessReport.id));
assert.deepEqual((await anotherBasic.send('feedback')).reports, []);
const readinessFeedback = {
  type: 'readiness', comment: 'Synthetic readiness feedback', submissionKey: randomUUID(),
  readinessReportId: readinessReport.id
};
await basic.send('feedback', { body: { ...readinessFeedback, readinessReportId: null }, status: 400 });
await basic.send('feedback', { body: { ...readinessFeedback, readinessReportId: randomUUID() }, status: 404 });
await anotherBasic.send('feedback', { body: readinessFeedback, status: 404 });
await trial.send('feedback', { body: readinessFeedback, status: 404 });
const linkedReport = await basic.send('feedback', { body: readinessFeedback });
assert.deepEqual(linkedReport.readinessReport, {
  id: readinessReport.id, track: readinessReport.track, createdAt: readinessReport.createdAt
});
assert.deepEqual(await basic.send('feedback', { body: readinessFeedback }), linkedReport);
assert.deepEqual((await basic.send('feedback')).items, [linkedReport, otherFeedback]);
assert.deepEqual((await trial.send('feedback')).items[0], linkedQuestion);
assert.deepEqual((await anotherBasic.send('feedback')).items, []);
console.log('Verified question and readiness context, saved question ordering, replay, and learner and tenant isolation.');

const missed = scoredAttempt.review.find(item => item.studyResource);
const correct = scoredAttempt.review.find(item => item.selected === item.correct);
assert.ok(missed && correct, 'The sample exam includes a missed and a correct answer');
const resourceFeedback = {
  type: 'resource', comment: 'Synthetic study resource feedback', submissionKey: randomUUID(),
  attemptId: trialExam, questionId: missed.id, studyResourceId: missed.studyResource.id
};
await trial.send('feedback', { body: { ...resourceFeedback, studyResourceId: null }, status: 400 });
await trial.send('feedback', { body: { ...resourceFeedback, studyResourceId: '0'.repeat(64) }, status: 404 });
await trial.send('feedback', { body: { ...resourceFeedback, questionId: correct.id }, status: 404 });
await trial.send('feedback', { body: { ...resourceFeedback, attemptId: basicExam }, status: 404 });
await anotherTrial.send('feedback', { body: resourceFeedback, status: 404 });
await basic.send('feedback', { body: resourceFeedback, status: 404 });
const linkedResource = await trial.send('feedback', { body: resourceFeedback });
assert.deepEqual(linkedResource.studyResource, missed.studyResource);
assert.equal(linkedResource.exam.id, trialExam);
assert.equal(linkedResource.question.id, missed.id);
assert.deepEqual(await trial.send('feedback', { body: resourceFeedback }), linkedResource);
await trial.send('feedback', { body: { ...resourceFeedback, studyResourceId: '0'.repeat(64) }, status: 409 });

const ticketDraft = {
  subject: 'Synthetic support experience', category: 'account', priority: 'low',
  description: 'Synthetic ticket for feedback verification', submissionKey: randomUUID()
};
const supportTicket = await basic.send('support-tickets', { body: ticketDraft });
const currentTicket = await basic.send(`support-ticket?id=${supportTicket.id}`);
const ticketFeedback = {
  type: 'ticket', comment: 'Synthetic support ticket feedback', submissionKey: randomUUID(), supportTicketId: supportTicket.id
};
await basic.send('feedback', { body: { ...ticketFeedback, supportTicketId: null }, status: 400 });
await basic.send('feedback', { body: { ...ticketFeedback, supportTicketId: randomUUID() }, status: 404 });
await anotherBasic.send('feedback', { body: ticketFeedback, status: 404 });
await trial.send('feedback', { body: ticketFeedback, status: 404 });
const linkedTicket = await basic.send('feedback', { body: ticketFeedback });
assert.deepEqual(linkedTicket.supportTicket, { id: supportTicket.id, reference: supportTicket.reference, subject: supportTicket.subject });
assert.deepEqual(await basic.send('feedback', { body: ticketFeedback }), linkedTicket);
assert.deepEqual(await basic.send(`support-ticket?id=${supportTicket.id}`), currentTicket);
assert.deepEqual((await trial.send('feedback')).items[0], linkedResource);
assert.deepEqual((await basic.send('feedback')).items, [linkedTicket, linkedReport, otherFeedback]);
assert.deepEqual((await anotherBasic.send('feedback')).items, []);
assert.deepEqual((await anotherTrial.send('feedback')).items, []);
console.log('Verified study resource and ticket ownership, unchanged ticket state, and private contextual history.');
