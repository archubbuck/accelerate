import { RequestError } from './attempts.mjs';

const idPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const isId = id => typeof id === 'string' && idPattern.test(id);

export async function assignSupportTicket(client, actor, roster, { id, assignee, submissionKey }) {
  if (!isId(id)) throw new RequestError(404, 'Ticket unavailable.');
  if (!isId(submissionKey)) throw new RequestError(400, 'The submission key is invalid.');
  const { rows: [ticket] } = await client.query(
    'SELECT id, tenant, learner FROM simulator_support_ticket WHERE id = $1', [id]);
  if (!ticket) throw new RequestError(404, 'Ticket unavailable.');
  if (assignee !== null && !roster.some(account => account.id === assignee)) {
    throw new RequestError(400, 'Choose a staff member from this tenant.');
  }
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended('support-assignment:' || $1, 0))", [ticket.id]);
  const { rows: [previous] } = await client.query(`
    SELECT assignee FROM simulator_support_assignment
    WHERE ticket_id = $1 AND actor = $2 AND submission_key = $3
  `, [ticket.id, actor, submissionKey]);
  if (previous) {
    if (previous.assignee !== assignee) throw new RequestError(409, 'This submission key was already used for a different assignment.');
  } else {
    await client.query(`
      INSERT INTO simulator_support_assignment (tenant, learner, ticket_id, actor, assignee, submission_key)
      VALUES ($1, $2, $3, $4, $5, $6)
    `, [ticket.tenant, ticket.learner, ticket.id, actor, assignee, submissionKey]);
  }
  return latestAssignment(client, ticket.id);
}

export async function latestAssignment(client, id) {
  const { rows: [row] } = await client.query(`
    SELECT assignee, created_at AS "assignedAt" FROM simulator_support_assignment
    WHERE ticket_id = $1 ORDER BY id DESC LIMIT 1
  `, [id]);
  return row ?? { assignee: null, assignedAt: null };
}
