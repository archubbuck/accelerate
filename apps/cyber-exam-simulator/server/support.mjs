import { randomUUID } from 'node:crypto';
import { supportCategories, supportLimits, supportPriorities } from '../shared/support-options.mjs';
import { RequestError } from './attempts.mjs';

const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const isId = value => typeof value === 'string' && uuidPattern.test(value);

function ticketSummary(row) {
  return {
    id: row.id, reference: `SUP-${row.reference}`, subject: row.subject, category: row.category,
    priority: row.priority, status: row.status, updatedAt: row.updated_at
  };
}

export async function supportHistory(client) {
  const { rows } = await client.query(`
    SELECT id, reference, subject, category, priority, status, updated_at
    FROM simulator_support_ticket ORDER BY updated_at DESC, reference DESC
  `);
  return rows.map(ticketSummary);
}

function contextFromRow(type, row) {
  return { type, id: row.id, track: row.track, date: row.date };
}

export async function supportContext(client) {
  const { rows: attempts } = await client.query(`
    SELECT id, track, started_at AS date FROM simulator_attempt
    WHERE mode = 'exam' ORDER BY started_at DESC, id DESC LIMIT 10
  `);
  const { rows: reports } = await client.query(`
    SELECT source_attempt AS id, track, created_at AS date FROM simulator_readiness_report
    ORDER BY created_at DESC, source_attempt DESC LIMIT 10
  `);
  return {
    attempts: attempts.map(row => contextFromRow('exam', row)),
    reports: reports.map(row => contextFromRow('readiness', row))
  };
}

async function loadContext(client, attempt, report) {
  if (!attempt && !report) return null;
  const { rows: [row] } = attempt
    ? await client.query(`
      SELECT id, track, started_at AS date FROM simulator_attempt WHERE id = $1 AND mode = 'exam'
    `, [attempt])
    : await client.query(`
      SELECT source_attempt AS id, track, created_at AS date FROM simulator_readiness_report WHERE source_attempt = $1
    `, [report]);
  if (!row) throw new RequestError(404, 'Linked context is unavailable.');
  return contextFromRow(attempt ? 'exam' : 'readiness', row);
}

async function ticketDetail(client, row) {
  return {
    ...ticketSummary(row), description: row.description, createdAt: row.created_at,
    context: await loadContext(client, row.attempt, row.readiness_report)
  };
}

export async function loadSupportTicket(client, id) {
  if (!isId(id)) throw new RequestError(404, 'Ticket unavailable.');
  const { rows: [row] } = await client.query('SELECT * FROM simulator_support_ticket WHERE id = $1', [id]);
  if (!row) throw new RequestError(404, 'Ticket unavailable.');
  return ticketDetail(client, row);
}

export async function createSupportTicket(client, tenant, learner, body) {
  const subject = validateText(body.subject, supportLimits.subject, 'Subject');
  const description = validateText(body.description, supportLimits.description, 'Description');
  const { category, priority, context, submissionKey } = body;
  if (typeof category !== 'string' || !Object.hasOwn(supportCategories, category)) {
    throw new RequestError(400, 'Select a ticket category.');
  }
  if (typeof priority !== 'string' || !Object.hasOwn(supportPriorities, priority)) {
    throw new RequestError(400, 'Select a ticket priority.');
  }
  if (!isId(submissionKey)) throw new RequestError(400, 'The submission key is invalid.');
  if (context != null && (!isId(context.id) || !['exam', 'readiness'].includes(context.type))) {
    throw new RequestError(400, 'Select an exam or readiness report.');
  }
  const attempt = context?.type === 'exam' ? context.id.toLowerCase() : null;
  const report = context?.type === 'readiness' ? context.id.toLowerCase() : null;
  const linkedContext = await loadContext(client, attempt, report);
  const { rows: [inserted] } = await client.query(`
    INSERT INTO simulator_support_ticket
      (id, tenant, learner, submission_key, subject, category, priority, description, attempt, readiness_report)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    ON CONFLICT (tenant, learner, submission_key) DO NOTHING RETURNING *
  `, [randomUUID(), tenant, learner, submissionKey, subject, category, priority, description, attempt, report]);
  if (inserted) return { ...ticketSummary(inserted), description, createdAt: inserted.created_at, context: linkedContext };

  const { rows: [existing] } = await client.query(
    'SELECT * FROM simulator_support_ticket WHERE submission_key = $1', [submissionKey]
  );
  if (existing.subject !== subject || existing.category !== category || existing.priority !== priority
    || existing.description !== description || existing.attempt !== attempt || existing.readiness_report !== report) {
    throw new RequestError(409, 'This submission key was already used for a different ticket.');
  }
  return { ...ticketSummary(existing), description, createdAt: existing.created_at, context: linkedContext };
}

function validateText(value, limit, label) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text || text.length > limit || text.includes('\0')) {
    throw new RequestError(400, `${label} must contain between 1 and ${limit} characters.`);
  }
  return text;
}
