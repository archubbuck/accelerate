import { randomUUID } from 'node:crypto';
import { RequestError } from './attempts.mjs';

const types = ['platform', 'exam', 'feature', 'bug'];
const classifications = ['general', 'content', 'usability', 'performance', 'access', 'suggestion', 'other'];
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const scored = "mode = 'exam' AND status IN ('submitted', 'expired')";
const pageSize = 20;

const fields = `feedback.id, feedback.type, feedback.rating, feedback.recommendation,
  feedback.classification, feedback.comment, feedback.created_at AS "createdAt",
  attempt.id AS "attemptId", attempt.track, attempt.finished_at AS "finishedAt"`;

function summary({ attemptId, track, finishedAt, ...item }) {
  return { ...item, exam: attemptId ? { id: attemptId, track, finishedAt } : null };
}

export async function listFeedback(client, before) {
  if (before !== undefined && (typeof before !== 'string' || !uuid.test(before))) {
    throw new RequestError(400, 'Invalid feedback page.');
  }
  const { rows } = await client.query(`
    SELECT ${fields}
    FROM simulator_feedback AS feedback
    LEFT JOIN simulator_attempt AS attempt ON attempt.id = feedback.attempt_id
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
    classification = null, attemptId = null } = body;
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
  if (attemptId !== null && (!['exam', 'bug'].includes(type) || typeof attemptId !== 'string' || !uuid.test(attemptId))) {
    throw new RequestError(400, 'Choose an available scored exam.');
  }
  return { type, submissionKey, comment: comment.trim(), rating, recommendation, classification, attemptId };
}

export async function createFeedback(client, tenant, learner, body) {
  const { type, submissionKey, comment, rating, recommendation, classification, attemptId } = validateFeedback(body);
  if (attemptId) {
    const { rowCount } = await client.query(`SELECT id FROM simulator_attempt WHERE id = $1 AND ${scored}`, [attemptId]);
    if (!rowCount) throw new RequestError(404, 'That scored exam is unavailable.');
  }
  await client.query(`
    INSERT INTO simulator_feedback (id, tenant, learner, submission_key, type, rating, recommendation, classification, comment, attempt_id)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    ON CONFLICT (tenant, learner, submission_key) DO NOTHING
  `, [randomUUID(), tenant, learner, submissionKey, type, rating, recommendation, classification, comment, attemptId]);
  const { rows: [saved] } = await client.query(`
    SELECT ${fields}
    FROM simulator_feedback AS feedback
    LEFT JOIN simulator_attempt AS attempt ON attempt.id = feedback.attempt_id
    WHERE feedback.submission_key = $1
  `, [submissionKey]);
  if (saved.type !== type || saved.comment !== comment || saved.rating !== rating ||
    saved.recommendation !== recommendation || saved.classification !== classification ||
    saved.attemptId !== (attemptId?.toLowerCase() ?? null)) {
    throw new RequestError(409, 'This submission key was already used for different feedback.');
  }
  return summary(saved);
}
