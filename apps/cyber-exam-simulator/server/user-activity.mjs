import { createHash } from 'node:crypto';
import { RequestError, score } from './attempts.mjs';
import { tracks } from './catalog.mjs';
import { scoped } from './database.mjs';
import { userDetails } from './user-management.mjs';

function readRange({ from = '', to = '', track = '' }) {
  const validDate = value => typeof value === 'string' && (!value || (
    /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString().slice(0, 10) === value
  ));
  if (!validDate(from) || !validDate(to) || (from && to && from > to)
    || typeof track !== 'string' || (track && !Object.hasOwn(tracks, track))) {
    throw new RequestError(400, 'Choose a valid date range and certification.');
  }
  return { from: from || null, to: to || null, track: track || null };
}

function examActivity(rows) {
  return rows.map(row => ({
    id: row.id,
    number: row.number,
    track: row.track,
    certification: tracks[row.track]?.name ?? row.track,
    status: row.status,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    correct: score(row),
    seconds: row.finished_at ? Math.max(0, Math.round((row.finished_at - row.started_at) / 1000)) : null,
    questions: row.questions.map(question => {
      const answered = Object.hasOwn(row.answers, question.id);
      const graded = ['submitted', 'expired'].includes(row.status);
      return {
        id: question.id,
        domain: question.domain ?? null,
        objective: question.objective ?? null,
        difficulty: question.difficulty ?? null,
        outcome: !answered ? 'unanswered' : !graded ? 'ungraded'
          : row.answers[question.id] === question.correct ? 'correct' : 'incorrect',
        milliseconds: row.question_timing_ms?.[question.id] ?? null
      };
    })
  }));
}

async function tenantSessions(tenant, person, directoryAdmin, from, to) {
  try {
    const { rows } = await scoped(tenant, '', client => client.query(`
      SELECT started_at AS "startedAt", ended_at AS "endedAt"
      FROM simulator_tenant_session WHERE tenant = $1 AND person = $2
        AND ($3::date IS NULL OR started_at >= ($3::date::timestamp AT TIME ZONE 'UTC'))
        AND ($4::date IS NULL OR started_at < (($4::date + 1)::timestamp AT TIME ZONE 'UTC'))
      ORDER BY started_at DESC LIMIT 251
    `, [tenant, person, from, to]), { directoryAdmin });
    return { rows: rows.slice(0, 250), truncated: rows.length > 250 };
  } catch (error) {
    if (error.code === '42P01') return null;
    throw error;
  }
}

export async function userActivity(tenant, directoryAdmin, id, organization, clerk, query) {
  const { from, to, track } = readRange(query);
  const details = await scoped(tenant, '', client =>
    userDetails(client, id, organization, clerk, { includeProfile: true }), { directoryAdmin, rosterAdmin: directoryAdmin });
  const { lastSignInAt, ...user } = details.user;
  const [result, sessions] = await Promise.all([
    user.enrolled ? scoped(tenant, user.id, client => client.query(`
      SELECT id, track, started_at, questions, answers, question_timing_ms, number,
        CASE WHEN status = 'active' AND deadline <= now() THEN 'expired' ELSE status END AS status,
        CASE WHEN status = 'active' AND deadline <= now() THEN deadline ELSE finished_at END AS finished_at
      FROM (
        SELECT *, row_number() OVER (PARTITION BY track ORDER BY started_at, id)::int AS number
        FROM simulator_attempt WHERE tenant = $1 AND learner = $2 AND mode = 'exam'
      ) AS attempts
      WHERE ($3::date IS NULL OR started_at >= ($3::date::timestamp AT TIME ZONE 'UTC'))
        AND ($4::date IS NULL OR started_at < (($4::date + 1)::timestamp AT TIME ZONE 'UTC'))
        AND ($5::text IS NULL OR track = $5)
      ORDER BY started_at DESC, id DESC LIMIT 101
    `, [tenant, user.id, from, to, track])) : { rows: [] },
    clerk ? tenantSessions(tenant, user.id, directoryAdmin, from, to) : null
  ]);
  const audit = details.audit.filter(event => {
    const date = new Date(event.createdAt).toISOString().slice(0, 10);
    return (!from || date >= from) && (!to || date <= to);
  }).map(({ target, actor, operation, createdAt, changes }) => ({
    actor, operation, createdAt,
    related: target === user.id ? null : target,
    membership: typeof changes?.membership?.after === 'string' ? changes.membership.after : null
  }));
  return { ...details, user, audit, attempts: examActivity(result.rows.slice(0, 100)), sessions,
    truncated: result.rows.length > 100 || Boolean(sessions?.truncated) || details.audit.length === 50 };
}

export async function recordTenantSession(tenant, person, sessionId, operation) {
  if (!['start', 'end'].includes(operation)) throw new RequestError(400, 'Invalid session action.');
  const digest = createHash('sha256').update(sessionId).digest('hex');
  try {
    await scoped(tenant, person, client => operation === 'start'
      ? client.query(`INSERT INTO simulator_tenant_session (tenant, person, session_digest)
          VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [tenant, person, digest])
      : client.query(`UPDATE simulator_tenant_session SET ended_at = clock_timestamp()
          WHERE tenant = $1 AND person = $2 AND session_digest = $3 AND ended_at IS NULL`, [tenant, person, digest]));
  } catch (error) {
    if (error.code !== '42P01') throw error;
  }
}
