import { hasPaidExamAccess } from './billing.mjs';
import { randomUUID } from 'node:crypto';
import { RequestError, score } from './attempts.mjs';
import { reviewStudyResource } from './study-resources.mjs';

const types = ['platform', 'exam', 'feature', 'bug', 'question', 'readiness', 'resource', 'ticket'];
const classifications = ['general', 'content', 'usability', 'performance', 'access', 'suggestion', 'other'];
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const scored = "mode = 'exam' AND status IN ('submitted', 'expired')";
const pageSize = 20;

const fields = `feedback.id, feedback.type, feedback.rating, feedback.recommendation,
  feedback.classification, feedback.comment, feedback.created_at AS "createdAt",
  attempt.id AS "attemptId", attempt.track, attempt.finished_at AS "finishedAt",
  feedback.question_id AS "questionId", feedback.question_position AS "questionPosition",
  report.source_attempt AS "reportId", report.track AS "reportTrack", report.created_at AS "reportCreatedAt",
  feedback.resource_id AS "resourceId", feedback.resource_title AS "resourceTitle",
  feedback.resource_url AS "resourceUrl",
  ticket.id AS "ticketId", 'SUP-' || ticket.reference AS "ticketReference", ticket.subject AS "ticketSubject"`;
const joins = `
  LEFT JOIN simulator_attempt AS attempt
    ON (attempt.tenant, attempt.learner, attempt.id) = (feedback.tenant, feedback.learner, feedback.attempt_id)
  LEFT JOIN simulator_readiness_report AS report
    ON (report.tenant, report.learner, report.source_attempt) = (feedback.tenant, feedback.learner, feedback.readiness_report)
  LEFT JOIN simulator_support_ticket AS ticket
    ON (ticket.tenant, ticket.learner, ticket.id) = (feedback.tenant, feedback.learner, feedback.support_ticket)`;

function summary({ attemptId, track, finishedAt, questionId, questionPosition, reportId, reportTrack, reportCreatedAt,
  resourceId, resourceTitle, resourceUrl, ticketId, ticketReference, ticketSubject, ...item }) {
  return {
    ...item,
    exam: attemptId ? { id: attemptId, track, finishedAt } : null,
    ...(questionId && { question: { id: questionId, position: questionPosition } }),
    ...(reportId && { readinessReport: { id: reportId, track: reportTrack, createdAt: reportCreatedAt } }),
    ...(resourceId && { studyResource: { id: resourceId, title: resourceTitle, url: resourceUrl } }),
    ...(ticketId && { supportTicket: { id: ticketId, reference: ticketReference, subject: ticketSubject } })
  };
}

export async function listFeedback(client, before) {
  if (before !== undefined && (typeof before !== 'string' || !uuid.test(before))) {
    throw new RequestError(400, 'Invalid feedback page.');
  }
  const { rows } = await client.query(`
    SELECT ${fields}
    FROM simulator_feedback AS feedback
    ${joins}
    WHERE $1::uuid IS NULL OR (feedback.created_at, feedback.id) < (
      SELECT created_at, id FROM simulator_feedback WHERE id = $1
    )
    ORDER BY feedback.created_at DESC, feedback.id DESC LIMIT $2
  `, [before ?? null, pageSize + 1]);
  const items = rows.slice(0, pageSize).map(summary);
  const exams = before ? [] : (await client.query(`
    SELECT id, track, finished_at AS "finishedAt", mode, status, questions, answers
    FROM simulator_attempt WHERE ${scored}
    ORDER BY finished_at DESC NULLS LAST, id DESC LIMIT 20
  `)).rows.map(row => ({
    id: row.id, track: row.track, finishedAt: row.finishedAt, score: score(row), count: row.questions.length
  }));
  const reports = before ? [] : (await client.query(`
    SELECT source_attempt AS id, track, created_at AS "createdAt"
    FROM simulator_readiness_report ORDER BY created_at DESC, source_attempt DESC LIMIT 20
  `)).rows;
  return { items, before: rows.length > pageSize ? items.at(-1).id : null, exams, reports };
}

export async function learnerFeedbackItem(client, id) {
  if (typeof id !== 'string' || !uuid.test(id)) throw new RequestError(404, 'Feedback unavailable.');
  const { rows: [item] } = await client.query(`
    SELECT ${fields} FROM simulator_feedback AS feedback
    ${joins}
    WHERE feedback.id = $1
  `, [id]);
  if (!item) throw new RequestError(404, 'Feedback unavailable.');
  return summary(item);
}

export function validateFeedback(body) {
  const { type, submissionKey, comment = '', rating = null, recommendation = null,
    classification = null, attemptId = null, questionId = null, readinessReportId = null, studyResourceId = null, supportTicketId = null } = body;
  if (!types.includes(type) || typeof submissionKey !== 'string' || !uuid.test(submissionKey)) {
    throw new RequestError(400, 'Choose a feedback type and try again.');
  }
  if (typeof comment !== 'string' || comment.length > 2000 || (type !== 'platform' && !comment.trim())) {
    throw new RequestError(400, 'Enter a comment of up to 2,000 characters.');
  }
  if ((rating !== null || type === 'platform') && (!Number.isInteger(rating) || rating < 1 || rating > 5)) {
    throw new RequestError(400, 'Choose a satisfaction rating from 1 to 5.');
  }
  if (recommendation !== null && (type !== 'platform' || !Number.isInteger(recommendation) ||
    recommendation < 0 || recommendation > 10)) {
    throw new RequestError(400, 'Enter a platform recommendation score from 0 to 10.');
  }
  if (classification !== null && !classifications.includes(classification)) {
    throw new RequestError(400, 'Choose an available issue classification.');
  }
  if (attemptId !== null && (!['exam', 'bug', 'question', 'resource'].includes(type) || typeof attemptId !== 'string' || !uuid.test(attemptId))) {
    throw new RequestError(400, 'Choose an available scored exam.');
  }
  if (['question', 'resource'].includes(type)
    ? attemptId === null || typeof questionId !== 'string' || !questionId.trim() || questionId.length > 256
    : questionId !== null) {
    throw new RequestError(400, 'Choose a question from a scored exam.');
  }
  if (type === 'readiness'
    ? typeof readinessReportId !== 'string' || !uuid.test(readinessReportId)
    : readinessReportId !== null) {
    throw new RequestError(400, 'Choose an available readiness report.');
  }
  if (type === 'resource'
    ? typeof studyResourceId !== 'string' || !/^[0-9a-f]{64}$/.test(studyResourceId)
    : studyResourceId !== null) {
    throw new RequestError(400, 'Choose a study resource from a scored exam.');
  }
  if (type === 'ticket'
    ? typeof supportTicketId !== 'string' || !uuid.test(supportTicketId)
    : supportTicketId !== null) {
    throw new RequestError(400, 'Choose an available support ticket.');
  }
  return { type, submissionKey, comment: comment.trim(), rating, recommendation, classification,
    attemptId: attemptId?.toLowerCase() ?? null, questionId, readinessReportId: readinessReportId?.toLowerCase() ?? null,
    studyResourceId, supportTicketId: supportTicketId?.toLowerCase() ?? null };
}

export async function createFeedback(client, tenant, learner, body) {
  const { type, submissionKey, comment, rating, recommendation, classification, attemptId, questionId,
    readinessReportId, studyResourceId, supportTicketId } = validateFeedback(body);
  const findSubmission = async () => {
    const { rows: [saved] } = await client.query(`
      SELECT ${fields}
      FROM simulator_feedback AS feedback
      ${joins}
      WHERE feedback.submission_key = $1
    `, [submissionKey]);
    if (!saved) return undefined;
    if (saved.type !== type || saved.comment !== comment || saved.rating !== rating ||
      saved.recommendation !== recommendation || saved.classification !== classification ||
      saved.attemptId !== attemptId || saved.questionId !== questionId || saved.reportId !== readinessReportId ||
      saved.resourceId !== studyResourceId || saved.ticketId !== supportTicketId) {
      throw new RequestError(409, 'This submission key was already used for different feedback.');
    }
    return summary(saved);
  };

  const previous = await findSubmission();
  if (previous) return previous;

  let questionPosition = null;
  let resource;
  if (attemptId) {
    const { rows: [attempt] } = await client.query(`
      SELECT track, requires_subscription, question.value, question.position::integer AS "questionPosition", answers -> $2::text AS selected
      FROM simulator_attempt
      LEFT JOIN LATERAL (
        SELECT value, position FROM jsonb_array_elements(questions) WITH ORDINALITY AS question(value, position)
        WHERE value->>'id' = $2 LIMIT 1
      ) AS question ON true
      WHERE id = $1 AND ${scored}
    `, [attemptId, questionId]);
    if (!attempt) throw new RequestError(404, 'That scored exam is unavailable.');
    if (questionId && attempt.requires_subscription && !await hasPaidExamAccess(client)) {
      throw new RequestError(403, 'A subscription is required for this certification.');
    }
    questionPosition = attempt.questionPosition;
    if (questionId && questionPosition === null) throw new RequestError(404, 'That question is unavailable in this exam.');
    if (studyResourceId) {
      resource = reviewStudyResource(attempt.track, attempt.value, attempt.selected);
      if (resource?.id !== studyResourceId) throw new RequestError(404, 'That study resource is unavailable for this question.');
    }
  }
  if (readinessReportId) {
    const { rowCount } = await client.query(
      'SELECT 1 FROM simulator_readiness_report WHERE source_attempt = $1', [readinessReportId]);
    if (!rowCount) throw new RequestError(404, 'That readiness report is unavailable.');
  }
  if (supportTicketId) {
    const { rowCount } = await client.query('SELECT 1 FROM simulator_support_ticket WHERE id = $1', [supportTicketId]);
    if (!rowCount) throw new RequestError(404, 'That support ticket is unavailable.');
  }
  await client.query(`
    INSERT INTO simulator_feedback (id, tenant, learner, submission_key, type, rating, recommendation,
      classification, comment, attempt_id, question_id, question_position, readiness_report,
      resource_id, resource_title, resource_url, support_ticket)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
    ON CONFLICT (tenant, learner, submission_key) DO NOTHING
  `, [randomUUID(), tenant, learner, submissionKey, type, rating, recommendation, classification, comment,
    attemptId, questionId, questionPosition, readinessReportId, studyResourceId, resource?.title ?? null,
    resource?.url ?? null, supportTicketId]);
  return findSubmission();
}

export async function staffFeedbackQueue(client, { before, review = 'unreviewed', q = '', type = '', classification = '' }) {
  if (before !== undefined && (typeof before !== 'string' || !uuid.test(before))) {
    throw new RequestError(400, 'Invalid feedback page.');
  }
  if (!['unreviewed', 'reviewed', 'all'].includes(review)) throw new RequestError(400, 'Invalid review filter.');
  if (typeof q !== 'string' || q.length > 120 || q.includes('\0')) {
    throw new RequestError(400, 'Search must be text and at most 120 characters.');
  }
  if (type !== '' && !types.includes(type)) throw new RequestError(400, 'Invalid feedback type filter.');
  if (classification !== '' && classification !== 'none' && !classifications.includes(classification)) {
    throw new RequestError(400, 'Invalid issue classification filter.');
  }
  const { rows } = await client.query(`
    SELECT feedback.id, feedback.type, feedback.classification, left(feedback.comment, 160) AS excerpt,
      feedback.created_at AS "createdAt", marker.reviewed_at AS "reviewedAt"
    FROM simulator_feedback AS feedback
    LEFT JOIN simulator_feedback_review AS marker
      ON (marker.tenant, marker.feedback_id) = (feedback.tenant, feedback.id)
    WHERE ($1::uuid IS NULL OR (feedback.created_at, feedback.id) < (
      SELECT created_at, id FROM simulator_feedback WHERE id = $1
    ))
      AND ($2 = 'all' OR (marker.reviewed_at IS NOT NULL) = ($2 = 'reviewed'))
      AND ($3 = '' OR strpos(lower(feedback.comment), lower($3)) > 0)
      AND ($4 = '' OR feedback.type = $4)
      AND ($5 = '' OR ($5 = 'none' AND feedback.classification IS NULL) OR feedback.classification = $5)
    ORDER BY feedback.created_at DESC, feedback.id DESC LIMIT $6
  `, [before ?? null, review, q.trim(), type, classification, pageSize + 1]);
  const items = rows.slice(0, pageSize);
  return { items, before: rows.length > pageSize ? items.at(-1).id : null };
}

export async function staffFeedbackItem(client, id, reviewer) {
  if (typeof id !== 'string' || !uuid.test(id)) throw new RequestError(404, 'Feedback unavailable.');
  const { rows: [owner] } = await client.query('SELECT tenant, learner FROM simulator_feedback WHERE id = $1', [id]);
  if (!owner) throw new RequestError(404, 'Feedback unavailable.');

  if (reviewer) {
    await client.query(`
      INSERT INTO simulator_feedback_review (tenant, feedback_id, reviewer)
      VALUES ($1, $2, $3)
      ON CONFLICT (tenant, feedback_id) DO NOTHING
    `, [owner.tenant, id, reviewer]);
  }

  // Resolve only the linked context for the authorized submission using its owner's existing read policies.
  await client.query("SELECT set_config('exam.learner', $1, true)", [owner.learner]);
  const { rows: [item] } = await client.query(`
    SELECT ${fields}, marker.reviewed_at AS "reviewedAt"
    FROM simulator_feedback AS feedback
    ${joins}
    LEFT JOIN simulator_feedback_review AS marker
      ON (marker.tenant, marker.feedback_id) = (feedback.tenant, feedback.id)
    WHERE feedback.id = $1
  `, [id]);
  const result = summary(item);
  if (result.question && result.exam) {
    const { rows: [question] } = await client.query(`
      SELECT value->>'prompt' AS prompt FROM simulator_attempt
      CROSS JOIN LATERAL jsonb_array_elements(questions) AS question(value)
      WHERE id = $1 AND value->>'id' = $2
    `, [result.exam.id, result.question.id]);
    result.question.prompt = question?.prompt;
  }
  return result;
}
