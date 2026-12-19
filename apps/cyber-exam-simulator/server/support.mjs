import { randomUUID } from 'node:crypto';
import { supportActivity, supportCategories, supportLimits, supportPriorities, supportStatuses } from '../shared/support-options.mjs';
import { scoped } from './database.mjs';
import { productionSupportLive, verifiedSupportRecipient } from './production-support-mail.mjs';
import { queueSupportMail } from './support-mail.mjs';
import { RequestError, score } from './attempts.mjs';

const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const isId = value => typeof value === 'string' && uuidPattern.test(value);
const summaryFields = 'id, reference, subject, category, priority, status, updated_at';
const queuePageSize = 25;

function ticketSummary(row) {
  return {
    id: row.id, reference: `SUP-${row.reference}`, subject: row.subject, category: row.category,
    priority: row.priority, status: row.status, updatedAt: row.updated_at
  };
}

export async function supportHistory(client) {
  const { rows } = await client.query(`
    SELECT ${summaryFields}
    FROM simulator_support_ticket ORDER BY updated_at DESC, reference DESC
  `);
  return rows.map(ticketSummary);
}

export async function supportQueue(client, query, staff) {
  const status = filterValue(query.status, supportStatuses);
  const category = filterValue(query.category, supportCategories);
  const priority = filterValue(query.priority, supportPriorities);
  const activity = filterValue(query.activity, supportActivity);
  const assignment = filterValue(query.assignment, { mine: true, unassigned: true });
  const before = query.before ?? null;
  if (before !== null && !isId(before)) throw new RequestError(400, 'Invalid queue page.');
  const days = activity === null ? null : Number.parseInt(activity, 10);
  const { rows } = await client.query(`
    SELECT ${summaryFields}, assignment.assignee FROM simulator_support_ticket AS ticket
    LEFT JOIN LATERAL (
      SELECT assignee FROM simulator_support_assignment
      WHERE (tenant, ticket_id) = (ticket.tenant, ticket.id) ORDER BY id DESC LIMIT 1
    ) assignment ON true
    WHERE ($1::text IS NULL OR status = $1) AND ($2::text IS NULL OR category = $2)
      AND ($3::text IS NULL OR priority = $3)
      AND ($4::int IS NULL OR updated_at >= now() - make_interval(days => $4))
      AND ($5::uuid IS NULL OR (updated_at, reference) < (
        SELECT updated_at, reference FROM simulator_support_ticket WHERE id = $5
      ))
      AND ($7::text IS NULL OR ($7 = 'unassigned' AND assignment.assignee IS NULL)
        OR ($7 = 'mine' AND assignment.assignee = $8::uuid))
    ORDER BY updated_at DESC, reference DESC LIMIT $6
  `, [status, category, priority, days, before, queuePageSize + 1, assignment, staff]);
  const items = rows.slice(0, queuePageSize).map(row => ({ ...ticketSummary(row), assignee: row.assignee }));
  return { items, before: rows.length > queuePageSize ? items.at(-1).id : null };
}

function filterValue(value, options) {
  if (value == null) return null;
  if (typeof value !== 'string' || !Object.hasOwn(options, value)) {
    throw new RequestError(400, 'Choose an available queue filter.');
  }
  return value;
}

function contextFromRow(type, row) {
  return { type, id: row.id, track: row.track, date: row.date };
}

export async function supportContext(client, { type, id, question } = {}) {
  const prefill = type != null || id != null || question != null
    ? await requestedContext(client, { type, id, question }, true) : null;
  const { rows: attempts } = await client.query(`
    SELECT id, track, started_at AS date, mode, status, questions, answers FROM simulator_attempt
    WHERE mode = 'exam' ORDER BY started_at DESC, id DESC LIMIT 10
  `);
  const { rows: reports } = await client.query(`
    SELECT source_attempt AS id, track, created_at AS date FROM simulator_readiness_report
    ORDER BY created_at DESC, source_attempt DESC LIMIT 10
  `);
  return {
    attempts: withPrefill(attempts.map(row => {
      const result = score(row);
      return {
        ...contextFromRow('exam', row),
        ...(result === null ? {} : { score: result, count: row.questions.length })
      };
    }), prefill, 'exam'),
    reports: withPrefill(reports.map(row => contextFromRow('readiness', row)), prefill, 'readiness'),
    ...(prefill && { prefill })
  };
}

function withPrefill(options, prefill, type) {
  return prefill?.type === type && !options.some(option => option.id === prefill.id)
    ? [prefill, ...options] : options;
}

function requestedContext(client, context, scored = false) {
  if (!isId(context.id) || !['exam', 'readiness'].includes(context.type)
    || (context.question != null && (context.type !== 'exam'
      || typeof context.question !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(context.question)))) {
    throw new RequestError(400, 'Select an exam or readiness report.');
  }
  return loadContext(client, context.type === 'exam' ? context.id : null,
    context.type === 'readiness' ? context.id : null, context.question, scored);
}

async function loadContext(client, attempt, report, question, scored = false) {
  if (!attempt && !report) return null;
  const { rows: [row] } = attempt
    ? await client.query(`
      SELECT id, track, started_at AS date, (
        SELECT ordinality::int FROM jsonb_array_elements(questions) WITH ORDINALITY AS item(value, ordinality)
        WHERE value->>'id' = $2 LIMIT 1
      ) AS question_number
      FROM simulator_attempt WHERE id = $1 AND mode = 'exam'
        AND (NOT $3::boolean OR status IN ('submitted', 'expired'))
    `, [attempt, question ?? null, scored || Boolean(question)])
    : await client.query(`
      SELECT source_attempt AS id, track, created_at AS date FROM simulator_readiness_report WHERE source_attempt = $1
    `, [report]);
  if (!row || (question && !row.question_number)) throw new RequestError(404, 'Linked context is unavailable.');
  return { ...contextFromRow(attempt ? 'exam' : 'readiness', row),
    ...(question && { question, questionNumber: row.question_number }) };
}

async function ticketDetail(client, row, { staff = false, linkedContext } = {}) {
  const { rows: events } = await client.query(`
    SELECT id, kind, actor_role AS "actorRole", message, status, created_at AS "createdAt"
    FROM simulator_support_event WHERE ticket_id = $1 ORDER BY id
  `, [row.id]);
  // Staff can see a ticket's linked metadata after its tenant-scoped row has been authorized.
  if (staff && (row.attempt || row.readiness_report)) {
    await client.query("SELECT set_config('exam.learner', $1, true)", [row.learner]);
  }
  return {
    ...ticketSummary(row), description: row.description, createdAt: row.created_at,
    context: linkedContext === undefined ? await loadContext(client, row.attempt, row.readiness_report, row.question_id) : linkedContext,
    events
  };
}

async function loadTicketRow(client, id) {
  if (!isId(id)) throw new RequestError(404, 'Ticket unavailable.');
  const { rows: [row] } = await client.query('SELECT * FROM simulator_support_ticket WHERE id = $1', [id]);
  if (!row) throw new RequestError(404, 'Ticket unavailable.');
  return row;
}

export async function loadSupportTicket(client, id, options) {
  return ticketDetail(client, await loadTicketRow(client, id), options);
}

export async function prepareLiveSupportReply(tenant, staff, ticketId) {
  const live = productionSupportLive(tenant);
  if (!live) return null;
  const { learner } = await scoped(tenant, '', client => loadTicketRow(client, ticketId), { supportStaff: staff });
  const email = await verifiedSupportRecipient(live, learner);
  return { ticketId, learner, email, campaign: live.campaign };
}

export async function createSupportTicket(client, tenant, learner, body, canary = null) {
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
  const linkedContext = context == null ? null : await requestedContext(client, context);
  const attempt = linkedContext?.type === 'exam' ? linkedContext.id : null;
  const report = linkedContext?.type === 'readiness' ? linkedContext.id : null;
  const question = linkedContext?.question ?? null;
  const { rows: [inserted] } = await client.query(`
    INSERT INTO simulator_support_ticket
      (id, tenant, learner, submission_key, subject, category, priority, description, attempt, readiness_report, question_id)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
    ON CONFLICT (tenant, learner, submission_key) DO NOTHING RETURNING *
  `, [randomUUID(), tenant, learner, submissionKey, subject, category, priority, description, attempt, report, question]);
  if (inserted) {
    await queueSupportMail(client, inserted, 'new-ticket', inserted.id, { canary });
    return { ...ticketSummary(inserted), description, createdAt: inserted.created_at, context: linkedContext, events: [] };
  }

  const { rows: [existing] } = await client.query(
    'SELECT * FROM simulator_support_ticket WHERE submission_key = $1', [submissionKey]
  );
  if (existing.subject !== subject || existing.category !== category || existing.priority !== priority
    || existing.description !== description || existing.attempt !== attempt || existing.readiness_report !== report || existing.question_id !== question) {
    throw new RequestError(409, 'This submission key was already used for a different ticket.');
  }
  return ticketDetail(client, existing, { linkedContext });
}

export async function updateSupportTicket(client, actor, body, canary = null, replyRecipient = null) {
  const staff = actor.role === 'staff';
  const { id, operation, submissionKey } = body;
  if (operation !== 'reply' && !(staff && operation === 'status')) {
    throw new RequestError(400, 'This ticket action is unavailable.');
  }
  if (!isId(submissionKey)) throw new RequestError(400, 'The submission key is invalid.');
  const message = operation === 'reply' ? validateText(body.message, supportLimits.description, 'Reply') : null;
  const status = operation === 'status' ? filterValue(body.status, supportStatuses) : null;
  if (operation === 'status' && !status) throw new RequestError(400, 'Choose a ticket status.');

  const ticket = await loadTicketRow(client, id);
  // Serialize replies and status changes, including the learner's automatic reopen.
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended('support-ticket:' || $1, 0))", [ticket.id]);
  const row = await loadTicketRow(client, ticket.id);
  const { rows: [previous] } = await client.query(`
    SELECT kind, message, status FROM simulator_support_event
    WHERE ticket_id = $1 AND actor_role = $2 AND actor = $3 AND submission_key = $4
  `, [row.id, actor.role, actor.id, submissionKey]);
  if (previous) {
    if (previous.kind !== operation || previous.message !== message || previous.status !== status) {
      throw new RequestError(409, 'This submission key was already used for a different ticket action.');
    }
    return ticketDetail(client, row, { staff });
  }

  if (operation === 'reply' && row.status === 'resolved') {
    throw new RequestError(409, 'This ticket is resolved.');
  }
  if (status === row.status) throw new RequestError(409, 'The ticket already has that status.');
  const event = await addEvent(client, row, actor, operation, submissionKey, message, status);
  if (staff && operation === 'reply') await queueSupportMail(client, row, 'staff-reply', event.rows[0].id, { canary, replyRecipient });

  const reopen = !staff && row.status === 'waiting';
  if (reopen) await addEvent(client, row, actor, 'status', null, null, 'open');
  const { rows: [updated] } = await client.query(`
    UPDATE simulator_support_ticket SET status = $2, updated_at = clock_timestamp()
    WHERE id = $1 RETURNING *
  `, [row.id, reopen ? 'open' : status ?? row.status]);
  return ticketDetail(client, updated, { staff });
}

function addEvent(client, row, actor, kind, submissionKey, message, status) {
  return client.query(`
    INSERT INTO simulator_support_event
      (ticket_id, tenant, learner, actor, actor_role, kind, submission_key, message, status)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id
  `, [row.id, row.tenant, row.learner, actor.id, actor.role, kind, submissionKey, message, status]);
}

function validateText(value, limit, label) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text || text.length > limit || text.includes('\0')) {
    throw new RequestError(400, `${label} must contain between 1 and ${limit} characters.`);
  }
  return text;
}
