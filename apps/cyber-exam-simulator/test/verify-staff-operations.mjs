import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

assert.ok(process.env.PREVIEW_ORIGIN, 'Set PREVIEW_ORIGIN to the deployment origin.');
const origin = new URL(process.env.PREVIEW_ORIGIN).origin;
const access = process.env.PREVIEW_ACCESS_COOKIE;
const fixtures = [
  ['trial-lab', process.env.EXAM_SUPPORT_TEST_TRIAL_TOKEN, process.env.EXAM_ADMIN_TEST_TRIAL_TOKEN],
  ['basic-lab', process.env.EXAM_SUPPORT_TEST_BASIC_TOKEN, process.env.EXAM_ADMIN_TEST_BASIC_TOKEN]
];
assert.ok(fixtures.every(([,support, admin]) => support && admin), 'Configure the admin and support tokens for both tenants.');

function client(tenant) {
  let cookie;
  return async (action, { body, status = 200, target = tenant } = {}) => {
    const cookies = [access, cookie].filter(Boolean).join('; ');
    const response = await fetch(`${origin}/api/v1/tenants/${target}/${action}`, {
      redirect: 'manual',
      headers: {
        ...(cookies && { cookie: cookies }),
        ...(body && { Origin: origin, 'Content-Type': 'application/json' })
      },
      ...(body && { method: 'POST', body: JSON.stringify(body) })
    });
    assert.equal(response.status, status, `${target} ${action}`);
    assert.match(response.headers.get('cache-control') ?? '', /no-store/);
    const session = response.headers.getSetCookie().find(value => /^(exam_|support_staff_)/.test(value));
    if (session) cookie = session.split(';')[0];
    return response.json();
  };
}

const cases = [];
for (const [tenant, supportToken, adminToken] of fixtures) {
  const shell = await fetch(`${origin}/t/${tenant}/feedback-queue`, {
    redirect: 'manual', headers: access ? { cookie: access } : {}
  });
  assert.equal(shell.status, 200);
  assert.match(await shell.text(), /<exam-root/);
  const learner = client(tenant);
  const staff = client(tenant);
  const admin = client(tenant);
  await learner('session', { body: {} });
  const ticket = await learner('support-tickets', { body: {
    subject: 'Synthetic assignment verification', description: 'Synthetic ticket for staff verification.',
    category: 'exam', priority: 'medium', submissionKey: randomUUID()
  } });
  const feedback = await learner('feedback', { body: {
    type: 'ticket', supportTicketId: ticket.id, comment: 'Synthetic feedback verification.', submissionKey: randomUUID()
  } });
  await learner('feedback-queue', { status: 403 });
  await learner(`feedback-staff-item?id=${feedback.id}`, { body: {}, status: 403 });
  await learner('support-assignment', { body: { id: ticket.id, assignee: null, submissionKey: randomUUID() }, status: 403 });
  assert.ok((await staff('support-staff-session', { body: { token: supportToken } })).permissions.includes('feedback.review'));
  await admin('support-staff-session', { body: { token: adminToken } });
  const queue = await staff('support-queue?assignment=unassigned');
  assert.ok(queue.items.some(item => item.id === ticket.id));
  assert.equal(queue.roster.length, 2);

  const assigned = { id: ticket.id, assignee: queue.roster[0].id, submissionKey: randomUUID() };
  assert.equal((await staff('support-assignment', { body: assigned })).assignee, assigned.assignee);
  assert.equal((await staff('support-assignment', { body: assigned })).assignee, assigned.assignee);
  await staff('support-assignment', { body: { ...assigned, assignee: null }, status: 409 });
  assert.equal((await admin(`support-staff-ticket?id=${ticket.id}`)).assignee, assigned.assignee);
  const learnerTicket = await learner(`support-ticket?id=${ticket.id}`);
  assert.equal(learnerTicket.assignee, undefined);
  assert.equal(learnerTicket.events.length, 0);

  const pending = await staff(`feedback-staff-item?id=${feedback.id}`);
  assert.equal(pending.supportTicket.id, ticket.id);
  assert.equal(pending.reviewedAt, null);
  assert.equal(pending.learner, undefined);
  const outcomes = await Promise.all([staff, admin].map(request => request(`feedback-staff-item?id=${feedback.id}`, { body: {} })));
  assert.ok(outcomes[0].reviewedAt);
  assert.equal(outcomes[0].reviewedAt, outcomes[1].reviewedAt);
  assert.ok((await staff('feedback-queue?review=reviewed')).items.some(item => item.id === feedback.id));
  assert.ok(!(await staff('feedback-queue?review=unreviewed')).items.some(item => item.id === feedback.id));
  cases.push({ tenant, staff, admin, ticket, feedback, roster: queue.roster });
}

for (const { tenant, staff, admin, ticket, feedback, roster } of cases) {
  const other = cases.find(item => item.tenant !== tenant);
  await staff('feedback-queue', { target: other.tenant, status: 403 });
  await staff(`feedback-staff-item?id=${other.feedback.id}`, { body: {}, status: 404 });
  await staff('support-assignment', { body: { id: other.ticket.id, assignee: roster[0].id, submissionKey: randomUUID() }, status: 404 });
  await staff('support-assignment', { body: { id: ticket.id, assignee: other.roster[0].id, submissionKey: randomUUID() }, status: 400 });
  assert.ok(!(await staff('feedback-queue')).items.some(item => item.id === other.feedback.id));
  assert.ok(!(await staff('support-queue')).roster.some(member => member.id === other.roster[0].id));
  const assignedQueues = await Promise.all([staff, admin].map(request => request('support-queue?assignment=mine')));
  assert.equal(assignedQueues.filter(queue => queue.items.some(item => item.id === ticket.id)).length, 1);
  assert.equal((await staff('support-assignment', { body: { id: ticket.id, assignee: null, submissionKey: randomUUID() } })).assignee, null);
  assert.ok((await staff('feedback-queue?review=reviewed')).items.some(item => item.id === feedback.id));
}
console.log('Assignment, linked feedback, review retries and cross-tenant denial passed for both tenants.');
