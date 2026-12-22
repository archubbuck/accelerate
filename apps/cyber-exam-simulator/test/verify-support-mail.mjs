import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { scoped, database } from '../server/database.mjs';
import { createSupportTicket, updateSupportTicket } from '../server/support.mjs';
import { deliverSupportMail } from '../server/support-mail.mjs';
import { productionSupportCanary, verifiedSupportCanary } from '../server/production-support-canary.mjs';

const tenant = 'trial-lab';
const learner = randomUUID();
const staff = randomUUID();
await scoped(tenant, learner, client => client.query('INSERT INTO simulator_membership VALUES ($1,$2)', [tenant, learner]));
const payload = { subject: 'PRIVATE SUBJECT', description: 'PRIVATE DESCRIPTION', category: 'exam', priority: 'medium', submissionKey: randomUUID() };
const create = () => scoped(tenant, learner, client => createSupportTicket(client, tenant, learner, payload));
try {
  const ticket = await create();
  assert.equal((await create()).id, ticket.id);
  process.env.EXAM_SUPPORT_MAIL_MODE = 'capture';
  await scoped(tenant, '', client => updateSupportTicket(client, { id: staff, role: 'staff' }, {
    id: ticket.id, operation: 'reply', message: 'PRIVATE REPLY', submissionKey: randomUUID()
  }), { supportStaff: staff });
  assert.deepEqual(await deliverSupportMail(tenant, '', { staff, ticketId: ticket.id, kind: 'staff-reply' }), { status: 'captured' });
  process.env.EXAM_SUPPORT_MAIL_MODE = 'resend';
  process.env.EXAM_SUPPORT_MAILBOXES = JSON.stringify({[tenant]:{staff:'staff@example.invalid',learner:'learner@example.invalid'}});
  process.env.EXAM_SUPPORT_FROM = 'sender@example.invalid';
  process.env.RESEND_API_KEY = 'verifier-only';
  const attempted = [];
  const send = async (_url, request) => {
    attempted.push([request.headers['Idempotency-Key'], request.body]);
    if (attempted.length === 1) throw Error('Provider unavailable');
    return Response.json({id:'test-message'}, {status:200});
  };
  const options = {ticketId:ticket.id, kind:'new-ticket', send};
  assert.deepEqual(await deliverSupportMail(tenant, learner, options), {status:'pending'});
  const result = await scoped(tenant, learner, client => client.query(
    "SELECT delivered_at FROM simulator_support_mail WHERE ticket_id=$1 AND kind='new-ticket'", [ticket.id]
  ));
  assert.deepEqual(result.rows, [{delivered_at:null}]);
  assert.deepEqual(await deliverSupportMail(tenant, learner, options), {status:'accepted'});
  assert.deepEqual(await deliverSupportMail(tenant, learner, options), {status:'none'});
  assert.equal(attempted.length, 2);
  assert.deepEqual(attempted[0], attempted[1]);
  assert.doesNotMatch(attempted[0][1], /PRIVATE/);
  assert.match(attempted[0][1], /staff@example.invalid/);
  const captured = await scoped(tenant, learner, client => client.query(
    "SELECT envelope FROM simulator_support_mail WHERE ticket_id=$1 AND kind='staff-reply' AND delivered_at IS NOT NULL",
    [ticket.id]
  ));
  assert.deepEqual(captured.rows[0].envelope.payload.to, ['learner@trial-lab.example.invalid']);
  assert.doesNotMatch(JSON.stringify(captured.rows[0].envelope), /PRIVATE/);
  console.log('Verified captured recipients, privacy, one durable job per replay, and retry with an identical provider payload.');

  const config = {
    tenant, learner, staff, ticketKey: randomUUID(), replyKey: randomUUID(),
    staffTo: 'staff-canary@example.invalid', learnerTo: 'verified-learner@example.invalid'
  };
  Object.assign(process.env, {
    VERCEL_ENV: 'production',
    EXAM_PRODUCTION_AUTH_ENABLED: '1',
    EXAM_PRODUCTION_AUTH_ORIGIN: 'https://exam.example.invalid',
    CLERK_PUBLISHABLE_KEY: 'pk_live_' + Buffer.from('clerk.example.invalid$').toString('base64'),
    CLERK_SECRET_KEY: 'sk_live_fixture',
    EXAM_SUPPORT_PRODUCTION_CANARY_ENABLED: '1',
    EXAM_SUPPORT_PRODUCTION_CANARY: JSON.stringify(config),
    EXAM_SUPPORT_PRODUCTION_STAFF_MAILBOXES: JSON.stringify({ [tenant]: 'production-staff@example.invalid' })
  });
  const providerCalls = [];
  let verifiedAddress = config.learnerTo;
  const resolveEmail = async (calledTenant, calledLearner) => {
    assert.equal(calledTenant, tenant);
    assert.equal(calledLearner, learner);
    return verifiedAddress;
  };
  const sendCanary = async (_url, request) => {
    providerCalls.push(JSON.parse(request.body));
    return Response.json({ id: 'test-canary-message' });
  };
  const canary = await verifiedSupportCanary(productionSupportCanary(tenant), resolveEmail);
  assert.ok(canary);
  const isolated = await scoped(tenant, learner, client =>
    createSupportTicket(client, tenant, learner, { ...payload, submissionKey: randomUUID() }, canary));
  const createCanary = () => scoped(tenant, learner, client =>
    createSupportTicket(client, tenant, learner, { ...payload, submissionKey: config.ticketKey }, canary));
  const canaryTicket = await createCanary();
  assert.equal((await createCanary()).id, canaryTicket.id);
  const deliverCanary = (ticketId, kind, actor = {}) =>
    deliverSupportMail(tenant, actor.staff ? '' : learner, { ticketId, kind, resolveEmail, send: sendCanary, ...actor });
  assert.deepEqual(await deliverCanary(isolated.id, 'new-ticket'), { status: 'none' });
  assert.deepEqual(await deliverCanary(ticket.id, 'new-ticket'), { status: 'none' });
  assert.deepEqual(await deliverSupportMail('basic-lab', learner, { send: sendCanary }), { status: 'disabled' });
  verifiedAddress = 'changed@example.invalid';
  assert.deepEqual(await deliverCanary(canaryTicket.id, 'new-ticket'), { status: 'pending' });
  assert.equal(providerCalls.length, 0);
  verifiedAddress = config.learnerTo;
  assert.deepEqual(await deliverCanary(canaryTicket.id, 'new-ticket'), { status: 'accepted' });
  const replyCanary = () => scoped(tenant, '', client => updateSupportTicket(client, { id: staff, role: 'staff' }, {
    id: canaryTicket.id, operation: 'reply', message: 'PRIVATE REPLY', submissionKey: config.replyKey
  }, canary), { supportStaff: staff });
  await replyCanary();
  await replyCanary();
  assert.deepEqual(await deliverCanary(canaryTicket.id, 'staff-reply', { staff: randomUUID() }), { status: 'disabled' });
  process.env.EXAM_SUPPORT_PRODUCTION_CANARY_ENABLED = '0';
  assert.deepEqual(await deliverCanary(canaryTicket.id, 'staff-reply', { staff }), { status: 'disabled' });
  process.env.EXAM_SUPPORT_PRODUCTION_CANARY_ENABLED = '1';
  assert.deepEqual(await deliverCanary(canaryTicket.id, 'staff-reply', { staff }), { status: 'accepted' });
  assert.deepEqual(await deliverCanary(canaryTicket.id, 'staff-reply', { staff }), { status: 'none' });
  assert.deepEqual(providerCalls.map(call => call.to), [[config.staffTo], [config.learnerTo]]);
  assert.equal(providerCalls[0].from, process.env.EXAM_SUPPORT_FROM);
  assert.doesNotMatch(JSON.stringify(providerCalls), /PRIVATE/);
  assert.match(providerCalls[0].text, new RegExp(`/t/${tenant}/support-queue/${canaryTicket.id}`));
  assert.match(providerCalls[1].text, new RegExp(`/t/${tenant}/support/${canaryTicket.id}`));
  console.log('Verified production canary recipients, address recheck, pause, tenant isolation, privacy and replay behavior.');

  process.env.EXAM_SUPPORT_PRODUCTION_CANARY_ENABLED = '0';
  const campaign = 'fieldstone-verification';
  process.env.EXAM_SUPPORT_PRODUCTION_LIVE_TENANTS = JSON.stringify({ [tenant]: campaign });
  providerCalls.length = 0;
  const northline = 'basic-lab';
  await scoped(northline, learner, client => client.query(
    'INSERT INTO simulator_membership VALUES ($1,$2)', [northline, learner]));
  const disabledTicket = await scoped(northline, learner, client =>
    createSupportTicket(client, northline, learner, { ...payload, submissionKey: randomUUID() }));
  await scoped(northline, '', client => updateSupportTicket(client, { id: staff, role: 'staff' }, {
    id: disabledTicket.id, operation: 'reply', message: 'PRIVATE REPLY', submissionKey: randomUUID()
  }), { supportStaff: staff });
  const disabledOutbox = await scoped(northline, learner, client => client.query(
    'SELECT id FROM simulator_support_mail WHERE ticket_id=$1', [disabledTicket.id]));
  assert.equal(disabledOutbox.rowCount, 0);
  assert.deepEqual(await deliverSupportMail(northline, learner, { send: sendCanary }), { status: 'disabled' });
  assert.deepEqual(await deliverCanary(isolated.id, 'new-ticket'), { status: 'none' });
  assert.deepEqual(await deliverCanary(canaryTicket.id, 'new-ticket'), { status: 'none' });

  const liveTicket = await scoped(tenant, learner, client =>
    createSupportTicket(client, tenant, learner, { ...payload, submissionKey: randomUUID() }));
  verifiedAddress = null;
  assert.deepEqual(await deliverCanary(liveTicket.id, 'new-ticket'), { status: 'accepted' });
  const liveReply = email => scoped(tenant, '', client => updateSupportTicket(client, { id: staff, role: 'staff' }, {
    id: liveTicket.id, operation: 'reply', message: 'PRIVATE REPLY', submissionKey: randomUUID()
  }, null, { email, learner, ticketId: liveTicket.id, campaign }), { supportStaff: staff });
  await liveReply(null);
  assert.deepEqual(await deliverCanary(liveTicket.id, 'staff-reply', { staff }), { status: 'none' });
  await liveReply(config.learnerTo);
  verifiedAddress = 'changed@example.invalid';
  assert.deepEqual(await deliverCanary(liveTicket.id, 'staff-reply', { staff }), { status: 'pending' });
  process.env.EXAM_SUPPORT_PRODUCTION_LIVE_TENANTS = JSON.stringify({ [tenant]: 'new-campaign' });
  verifiedAddress = config.learnerTo;
  assert.deepEqual(await deliverCanary(liveTicket.id, 'staff-reply', { staff }), { status: 'none' });
  process.env.EXAM_SUPPORT_PRODUCTION_LIVE_TENANTS = JSON.stringify({ [tenant]: campaign });
  assert.deepEqual(await deliverCanary(liveTicket.id, 'staff-reply', { staff }), { status: 'accepted' });
  assert.deepEqual(providerCalls.map(call => call.to), [['production-staff@example.invalid'], [config.learnerTo]]);
  assert.doesNotMatch(JSON.stringify(providerCalls), /PRIVATE|\[Canary\]/);
  console.log('Verified live Fieldstone routing, Northline suppression, verified reply eligibility, and release isolation.');
} finally {
  await database().end();
}
