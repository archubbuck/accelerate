import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { scoped, database } from '../server/database.mjs';
import { createSupportTicket, updateSupportTicket } from '../server/support.mjs';
import { deliverSupportMail } from '../server/support-mail.mjs';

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
} finally {
  await database().end();
}
