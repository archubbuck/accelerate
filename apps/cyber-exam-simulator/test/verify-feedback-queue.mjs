import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

assert.ok(process.env.PREVIEW_ORIGIN, 'Set PREVIEW_ORIGIN to the protected Preview origin.');
const origin = new URL(process.env.PREVIEW_ORIGIN).origin;
const access = process.env.PREVIEW_ACCESS_COOKIE;
const trialToken = process.env.EXAM_SUPPORT_TEST_TRIAL_TOKEN;
const basicToken = process.env.EXAM_SUPPORT_TEST_BASIC_TOKEN;
assert.ok(trialToken && basicToken, 'Provide both tenant staff test tokens.');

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

function session(tenant) {
  const base = `/api/v1/tenants/${tenant}`;
  return {
    async signIn(token, status = 200) {
      const route = token ? 'support-staff-session' : 'session';
      const response = await request(`${base}/${route}`, { body: token ? { token } : {}, status });
      if (status === 200) {
        const prefix = token ? 'support_staff_' : 'exam_';
        const header = response.headers.getSetCookie().find(entry => entry.startsWith(prefix));
        assert.ok(header);
        this.cookie = header.split(';')[0];
      }
    },
    async send(action, options = {}) {
      const response = await request(`${base}/${action}`, { cookie: this.cookie, ...options });
      assert.match(response.headers.get('cache-control') ?? '', /no-store/);
      return response.json();
    }
  };
}

async function missedQuestion(learner) {
  let exam = await learner.send('start', { body: { mode: 'exam', track: 'comptia-cloud' } });
  const change = (operation, value) => learner.send('attempt', {
    body: { id: exam.id, revision: exam.revision, operation, value }
  });
  for (let index = 0; index < exam.count; index++) {
    exam = await change('answer', 0);
    if (index + 1 < exam.count) exam = await change('move', index + 1);
  }
  exam = await change('submit');
  return { exam, question: exam.review.find(item => item.studyResource) };
}

async function queueContains(staff, id, review) {
  const cursors = new Set();
  let before;
  do {
    const query = new URLSearchParams({ review });
    if (before) query.set('before', before);
    const page = await staff.send(`feedback-queue?${query}`);
    if (page.items.some(item => item.id === id)) return true;
    before = page.before;
    if (before) {
      assert.ok(!cursors.has(before), 'Queue cursor should advance');
      cursors.add(before);
    }
  } while (before);
  return false;
}

const trial = session('trial-lab');
const basic = session('basic-lab');
const trialStaff = session('trial-lab');
const basicStaff = session('basic-lab');
await Promise.all([
  trial.signIn(), basic.signIn(), trialStaff.signIn(trialToken), basicStaff.signIn(basicToken)
]);
await session('basic-lab').signIn(trialToken, 401);
await session('trial-lab').signIn(basicToken, 401);
await session('trial-lab').send('feedback-queue', { status: 403 });
await basic.send('feedback-queue', { cookie: trialStaff.cookie, status: 403 });
await trial.send('feedback-queue', { cookie: basicStaff.cookie, status: 403 });
await trialStaff.send('feedback', { status: 401 });
assert.deepEqual(await (await request('/api/health')).json(), { status: 'ok' });

const [{ exam, question }, ticket] = await Promise.all([
  missedQuestion(trial),
  basic.send('support-tickets', { body: {
    subject: 'Synthetic feedback queue ticket', category: 'account', priority: 'low',
    description: 'Synthetic support ticket for Preview verification.', submissionKey: randomUUID()
  } })
]);
const [questionEntry, ticketEntry] = await Promise.all([
  trial.send('feedback', { body: { type: 'resource', comment: 'Synthetic study resource feedback for staff',
    attemptId: exam.id, questionId: question.id, studyResourceId: question.studyResource.id, submissionKey: randomUUID() } }),
  basic.send('feedback', { body: { type: 'ticket', comment: 'Synthetic ticket feedback for staff',
    supportTicketId: ticket.id, submissionKey: randomUUID() } })
]);
const questionRoute = `feedback-staff-item?id=${questionEntry.id}`;
const ticketRoute = `feedback-staff-item?id=${ticketEntry.id}`;
for (const [tenant, id] of [['trial-lab', questionEntry.id], ['basic-lab', ticketEntry.id]]) {
  for (const path of [`/t/${tenant}/feedback-queue`, `/t/${tenant}/feedback-queue/${id}`]) {
    assert.match(await (await request(path)).text(), /<exam-root>/);
  }
}
assert.deepEqual(await Promise.all([
  queueContains(trialStaff, questionEntry.id, 'unreviewed'),
  queueContains(basicStaff, ticketEntry.id, 'unreviewed')
]), [true, true]);

await Promise.all([
  basicStaff.send(questionRoute, { status: 404 }),
  basicStaff.send(questionRoute, { status: 404, body: {} }),
  trialStaff.send(ticketRoute, { status: 404 }),
  trialStaff.send(ticketRoute, { status: 404, body: {} }),
  trial.send(questionRoute, { status: 403 }),
  basic.send(ticketRoute, { status: 403, body: {} })
]);
const [resourceDetail, ticketDetail] = await Promise.all([
  trialStaff.send(questionRoute), basicStaff.send(ticketRoute)
]);
assert.equal(resourceDetail.question.prompt, question.prompt);
assert.deepEqual(resourceDetail.exam, questionEntry.exam);
assert.deepEqual(resourceDetail.studyResource, questionEntry.studyResource);
assert.deepEqual(ticketDetail.supportTicket, ticketEntry.supportTicket);
assert.equal(resourceDetail.reviewedAt, null);
assert.equal(ticketDetail.reviewedAt, null);

const [review, retry, ticketReview] = await Promise.all([
  trialStaff.send(questionRoute, { body: {} }), trialStaff.send(questionRoute, { body: {} }),
  basicStaff.send(ticketRoute, { body: {} })
]);
assert.ok(review.reviewedAt && ticketReview.reviewedAt);
assert.deepEqual(review, retry);
assert.deepEqual(await trialStaff.send(questionRoute), review);
assert.deepEqual(await basicStaff.send(ticketRoute), ticketReview);
assert.deepEqual(await Promise.all([
  queueContains(trialStaff, questionEntry.id, 'reviewed'),
  queueContains(basicStaff, ticketEntry.id, 'reviewed'),
  queueContains(trialStaff, questionEntry.id, 'unreviewed'),
  queueContains(basicStaff, ticketEntry.id, 'unreviewed'),
  queueContains(trialStaff, ticketEntry.id, 'all'),
  queueContains(basicStaff, questionEntry.id, 'all')
]), [true, true, false, false, false, false]);
assert.equal((await trial.send('feedback')).items.find(item => item.id === questionEntry.id).reviewedAt, undefined);
console.log('Verified staff sign-in reuse, linked feedback context, one-time review, and tenant isolation for list, detail, and review.');
