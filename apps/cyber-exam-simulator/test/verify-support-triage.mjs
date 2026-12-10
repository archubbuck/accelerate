import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';

assert.ok(process.env.PREVIEW_ORIGIN, 'Set PREVIEW_ORIGIN to the deployment origin.');
const origin = new URL(process.env.PREVIEW_ORIGIN).origin;
const trialToken = process.env.EXAM_SUPPORT_TEST_TRIAL_TOKEN;
const basicToken = process.env.EXAM_SUPPORT_TEST_BASIC_TOKEN;
assert.ok(trialToken && basicToken && trialToken !== basicToken, 'Set independent staff test tokens for both tenants.');

function client(tenant) {
  let cookie;
  return async (action, { body, status = 200 } = {}) => {
    const cookies = [process.env.PREVIEW_ACCESS_COOKIE, cookie].filter(Boolean).join('; ');
    const response = await fetch(`${origin}/api/v1/tenants/${tenant}/${action}`, {
      redirect: 'manual',
      headers: {
        ...(cookies && { cookie: cookies }),
        ...(body && { Origin: origin, 'Content-Type': 'application/json' })
      },
      ...(body && { method: 'POST', body: JSON.stringify(body) })
    });
    assert.equal(response.status, status, `${tenant} ${action}`);
    const session = response.headers.getSetCookie().find(value => /^(exam_|support_staff_)/.test(value));
    if (session) cookie = session.split(';')[0];
    return response.json();
  };
}

const accessHeaders = process.env.PREVIEW_ACCESS_COOKIE ? { cookie: process.env.PREVIEW_ACCESS_COOKIE } : {};
const health = await fetch(`${origin}/api/health`, { headers: accessHeaders });
assert.equal(health.status, 200);
assert.deepEqual(await health.json(), { status: 'ok' });

const owner = client('trial-lab');
const anotherLearner = client('trial-lab');
const otherTenantLearner = client('basic-lab');
await Promise.all([owner, anotherLearner, otherTenantLearner].map(request => request('session', { body: {} })));
await owner('support-queue', { status: 403 });
await owner('support-staff-session', { body: { token: randomBytes(32).toString('base64url') }, status: 401 });
assert.deepEqual(await owner('support-staff-session'), { signedIn: false, permissions: [] });

function draft() {
  return {
    subject: 'Synthetic triage verification', description: 'Test request for the staff workflow.',
    category: 'exam', priority: 'high', submissionKey: randomUUID()
  };
}
const exam = await owner('start', { body: { mode: 'exam' } });
const [ticket, secondTicket, otherTicket] = await Promise.all([
  owner('support-tickets', { body: { ...draft(), context: { type: 'exam', id: exam.id } } }),
  anotherLearner('support-tickets', { body: draft() }),
  otherTenantLearner('support-tickets', { body: draft() })
]);

const trialStaff = client('trial-lab');
const basicStaff = client('basic-lab');
await trialStaff('support-staff-session', { body: { token: basicToken }, status: 401 });
await basicStaff('support-staff-session', { body: { token: trialToken }, status: 401 });
assert.deepEqual(await trialStaff('support-staff-session', { body: { token: trialToken } }), { signedIn: true, permissions: ['support.read', 'support.update', 'feedback.review'] });
assert.deepEqual(await basicStaff('support-staff-session', { body: { token: basicToken } }), { signedIn: true, permissions: ['support.read', 'support.update', 'feedback.review'] });
await trialStaff('support-tickets', { status: 401 });

const staffTicket = `support-staff-ticket?id=${ticket.id}`;
const learnerTicket = `support-ticket?id=${ticket.id}`;
const queue = await trialStaff('support-queue?status=open&category=exam&priority=high&activity=7d');
assert.ok(queue.items.some(item => item.id === ticket.id));
assert.ok(queue.items.some(item => item.id === secondTicket.id));
assert.ok(queue.items.every(item => item.status === 'open' && item.category === 'exam' && item.priority === 'high'));
assert.ok(!queue.items.some(item => item.id === otherTicket.id));
const otherQueue = await basicStaff('support-queue?status=open&category=exam&priority=high&activity=7d');
assert.ok(otherQueue.items.some(item => item.id === otherTicket.id));
assert.ok(!otherQueue.items.some(item => item.id === ticket.id));
await trialStaff('support-queue?priority=unknown', { status: 400 });

const supportReply = { id: ticket.id, operation: 'reply', message: 'Can you share what happened?', submissionKey: randomUUID() };
const setStatus = status => ({ id: ticket.id, operation: 'status', status, submissionKey: randomUUID() });
const waiting = setStatus('waiting');
await owner(staffTicket, { status: 403 });
await owner('support-staff-ticket', { body: waiting, status: 403 });
await owner('support-ticket', { body: waiting, status: 400 });
await anotherLearner(learnerTicket, { status: 404 });
await otherTenantLearner(learnerTicket, { status: 404 });
await anotherLearner('support-ticket', { body: supportReply, status: 404 });
await otherTenantLearner('support-ticket', { body: supportReply, status: 404 });
await basicStaff(staffTicket, { status: 404 });
await trialStaff(`support-staff-ticket?id=${otherTicket.id}`, { status: 404 });
await basicStaff('support-staff-ticket', { body: waiting, status: 404 });
await basicStaff('support-staff-ticket', { body: supportReply, status: 404 });

const initial = await trialStaff(staffTicket);
assert.deepEqual(initial.context, ticket.context);
assert.deepEqual(initial.events, []);
const replied = await trialStaff('support-staff-ticket', { body: supportReply });
assert.deepEqual(replied.events.map(event => [event.actorRole, event.message]), [['staff', supportReply.message]]);
assert.deepEqual(await trialStaff('support-staff-ticket', { body: supportReply }), replied);
await trialStaff('support-staff-ticket', { body: { ...supportReply, message: 'Different text' }, status: 409 });
const waitingTicket = await trialStaff('support-staff-ticket', { body: waiting });
assert.equal(waitingTicket.status, 'waiting');
assert.equal((await owner(learnerTicket)).status, 'waiting');

const learnerReply = { id: ticket.id, operation: 'reply', message: 'Here are the steps.', submissionKey: randomUUID() };
const [open, replay] = await Promise.all([
  owner('support-ticket', { body: learnerReply }),
  owner('support-ticket', { body: learnerReply })
]);
assert.deepEqual(replay, open);
assert.equal(open.status, 'open');
assert.deepEqual(open.events.map(event => [event.actorRole, event.kind, event.message ?? event.status]), [
  ['staff', 'reply', supportReply.message],
  ['staff', 'status', 'waiting'],
  ['learner', 'reply', learnerReply.message],
  ['learner', 'status', 'open']
]);
assert.ok(open.events.every(event => Number.isFinite(Date.parse(event.createdAt))));
const { assignee, assignedAt, roster, ...staffThread } = await trialStaff(staffTicket);
assert.equal(assignee, null);
assert.equal(assignedAt, null);
assert.ok(roster.length);
assert.deepEqual(staffThread, open);

const resolved = await trialStaff('support-staff-ticket', { body: setStatus('resolved') });
assert.equal(resolved.status, 'resolved');
assert.deepEqual(await owner(learnerTicket), resolved);
assert.deepEqual(await owner('support-ticket', { body: learnerReply }), resolved);
await owner('support-ticket', { body: { ...learnerReply, submissionKey: randomUUID() }, status: 409 });
assert.ok((await trialStaff('support-queue?status=resolved')).items.some(item => item.id === ticket.id));

const batch = [];
for (let index = 0; index < 26; index++) {
  batch.push(await anotherLearner('support-tickets', { body: { ...draft(), category: 'study-resource', priority: 'low' } }));
}
const pageFilter = 'status=open&category=study-resource&priority=low';
const pageOne = await trialStaff(`support-queue?${pageFilter}`);
assert.equal(pageOne.items.length, 25);
assert.ok(pageOne.before);
const pageTwo = await trialStaff(`support-queue?${pageFilter}&before=${pageOne.before}`);
const seen = new Set([...pageOne.items, ...pageTwo.items].map(item => item.id));
assert.ok(batch.every(item => seen.has(item.id)));
assert.equal(seen.size, pageOne.items.length + pageTwo.items.length);

for (const [tenant, id] of [['trial-lab', ticket.id], ['basic-lab', otherTicket.id]]) {
  const page = await fetch(`${origin}/t/${tenant}/support-queue/${id}`, { headers: accessHeaders });
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<exam-root>/);
}
await trialStaff('support-staff-session', { body: { signOut: true } });
await trialStaff('support-queue', { status: 403 });
console.log('Verified tenant staff sign-in, queue filters, cross-tenant and learner roles, thread history, retry deduplication, and ticket status transitions.');
