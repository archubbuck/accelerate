import { randomUUID } from 'node:crypto';
import { RequestError } from './attempts.mjs';

const types = ['platform', 'exam', 'feature', 'bug', 'question', 'readiness'];
const classifications = ['general', 'content', 'usability', 'performance', 'access', 'suggestion', 'other'];
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const scored = "mode = 'exam' AND status IN ('submitted', 'expired')";
const pageSize = 20;

const fields = `feedback.id, feedback.type, feedback.rating, feedback.recommendation,
  feedback.classification, feedback.comment, feedback.created_at AS "createdAt",
  attempt.id AS "attemptId", attempt.track, attempt.finished_at AS "finishedAt",
  feedback.question_id AS "questionId", feedback.question_position AS "questionPosition",
  report.source_attempt AS "reportId", report.track AS "reportTrack", report.created_at AS "reportCreatedAt"`;
const joins = `
  LEFT JOIN simulator_attempt AS attempt
    ON (attempt.tenant, attempt.learner, attempt.id) = (feedback.tenant, feedback.learner, feedback.attempt_id)
  LEFT JOIN simulator_readiness_report AS report
    ON (report.tenant, report.learner, report.source_attempt) = (feedback.tenant, feedback.learner, feedback.readiness_report)`;

function summary({ attemptId, track, finishedAt, questionId, questionPosition, reportId, reportTrack, reportCreatedAt, ...item }) {
  return {
    ...item,
    exam: attemptId ? { id: attemptId, track, finishedAt } : null,
    ...(questionId && { question: { id: questionId, position: questionPosition } }),
    ...(reportId && { readinessReport: { id: reportId, track: reportTrack, createdAt: reportCreatedAt } })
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
    SELECT id, track, finished_at AS "finishedAt"
    FROM simulator_attempt WHERE ${scored}
    ORDER BY finished_at DESC NULLS LAST, id DESC LIMIT 20
  `)).rows;
  return { items, before: rows.length > pageSize ? items.at(-1).id : null, exams };
}

export function validateFeedback(body) {
  const { type, submissionKey, comment = '', rating = null, recommendation = null,
    classification = null, attemptId = null, questionId = null, readinessReportId = null } = body;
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
  if (attemptId !== null && (!['exam', 'bug', 'question'].includes(type) || typeof attemptId !== 'string' || !uuid.test(attemptId))) {
    throw new RequestError(400, 'Choose an available scored exam.');
  }
  if (type === 'question'
    ? attemptId === null || typeof questionId !== 'string' || !questionId.trim() || questionId.length > 256
    : questionId !== null) {
    throw new RequestError(400, 'Choose a question from a scored exam.');
  }
  if (type === 'readiness'
    ? typeof readinessReportId !== 'string' || !uuid.test(readinessReportId)
    : readinessReportId !== null) {
    throw new RequestError(400, 'Choose an available readiness report.');
  }
  return { type, submissionKey, comment: comment.trim(), rating, recommendation, classification,
    attemptId: attemptId?.toLowerCase() ?? null, questionId, readinessReportId: readinessReportId?.toLowerCase() ?? null };
}

export async function createFeedback(client, tenant, learner, body) {
  const { type, submissionKey, comment, rating, recommendation, classification, attemptId, questionId, readinessReportId } = validateFeedback(body);
  let questionPosition = null;
  if (attemptId) {
    const { rows: [attempt] } = await client.query(`
      SELECT (
        SELECT position::integer FROM jsonb_array_elements(questions) WITH ORDINALITY AS question(value, position)
        WHERE value->>'id' = $2 LIMIT 1
      ) AS "questionPosition"
      FROM simulator_attempt WHERE id = $1 AND ${scored}
    `, [attemptId, questionId]);
    if (!attempt) throw new RequestError(404, 'That scored exam is unavailable.');
    questionPosition = attempt.questionPosition;
    if (questionId && questionPosition === null) throw new RequestError(404, 'That question is unavailable in this exam.');
  }
  if (readinessReportId) {
    const { rowCount } = await client.query(
      'SELECT 1 FROM simulator_readiness_report WHERE source_attempt = $1', [readinessReportId]);
    if (!rowCount) throw new RequestError(404, 'That readiness report is unavailable.');
  }
  await client.query(`
    INSERT INTO simulator_feedback (id, tenant, learner, submission_key, type, rating, recommendation,
      classification, comment, attempt_id, question_id, question_position, readiness_report)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
    ON CONFLICT (tenant, learner, submission_key) DO NOTHING
  `, [randomUUID(), tenant, learner, submissionKey, type, rating, recommendation, classification, comment, attemptId, questionId, questionPosition, readinessReportId]);
  const { rows: [saved] } = await client.query(`
    SELECT ${fields}
    FROM simulator_feedback AS feedback
    ${joins}
    WHERE feedback.submission_key = $1
  `, [submissionKey]);
  if (saved.type !== type || saved.comment !== comment || saved.rating !== rating ||
    saved.recommendation !== recommendation || saved.classification !== classification ||
    saved.attemptId !== attemptId || saved.questionId !== questionId || saved.reportId !== readinessReportId) {
    throw new RequestError(409, 'This submission key was already used for different feedback.');
  }
  return summary(saved);
}
