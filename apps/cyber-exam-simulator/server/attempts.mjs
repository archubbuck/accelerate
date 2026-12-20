import { hasPaidExamAccess } from './billing.mjs';
import { randomInt, randomUUID } from 'node:crypto';
import { questions } from './questions.mjs';
import { sampleBank, subscriptionBank } from './exam-content.mjs';
import { trackPolicy } from './catalog.mjs';
import { managedBank, restrictCounts } from './question-management.mjs';
import { reviewStudyResource } from './study-resources.mjs';

export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function draw(questions, count) {
  const pool = [...questions];
  for (let index = 0; index < count; index++) {
    const other = randomInt(index, pool.length);
    [pool[index], pool[other]] = [pool[other], pool[index]];
  }
  return pool.slice(0, count);
}

export function sampleQuestions(count, track = 'isc2-cc', tier = 'free', mode = 'study', allowProduction = false) {
  const pool = tier === 'subscription' ? subscriptionBank(track, allowProduction) : track === 'isc2-cc' ? questions : sampleBank(track);
  return selectFromBank(pool, count, tier, mode);
}

function selectFromBank(pool, count, tier, mode) {
  if (tier !== 'subscription' || mode !== 'exam' || count === pool.length) return draw(pool, count);

  const domains = Map.groupBy(pool, question => question.domain);
  // Allocate shorter exams by bank proportions, then fill the leftover slots by largest remainder.
  const quotas = [...domains.values()].map(items => {
    const quota = count * items.length;
    return { items, slots: Math.floor(quota / pool.length), remainder: quota % pool.length };
  }).sort((a, b) => b.remainder - a.remainder);
  const left = count - quotas.reduce((total, quota) => total + quota.slots, 0);
  const selected = quotas.flatMap(({ items, slots }, index) => draw(items, slots + Number(index < left)));
  return draw(selected, selected.length);
}

export function score(attempt) {
  if (!['submitted', 'expired'].includes(attempt.status) || attempt.mode !== 'exam') return null;
  return attempt.questions.filter(question => attempt.answers[question.id] === question.correct).length;
}

export function present(attempt) {
  const current = attempt.questions[attempt.cursor];
  const track = attempt.track ?? 'isc2-cc';
  const review = score(attempt);
  const mayReveal = review !== null || attempt.revealed.includes(current.id);
  const answer = ({ correct, explanation, reference }) => ({ correct, explanation, reference });
  return {
    id: attempt.id,
    mode: attempt.mode,
    track,
    tier: attempt.requires_subscription ? 'subscription' : 'free',
    status: attempt.status,
    cursor: attempt.cursor,
    count: attempt.questions.length,
    deadline: attempt.deadline,
    answered: Object.keys(attempt.answers).length,
    flagged: attempt.questions.flatMap((item, index) => attempt.flags.includes(item.id) ? [index] : []),
    revision: attempt.revision,
    startedAt: attempt.started_at,
    finishedAt: attempt.finished_at,
    score: review, passingScore: attempt.passing_score ?? 70,
    question: {
      id: current.id, prompt: current.prompt, domain: current.domain, options: current.options,
      selected: attempt.answers[current.id] ?? null,
      ...(mayReveal ? answer(current) : {})
    },
    ...(review === null ? {} : {
      review: attempt.questions.map(item => {
        const selected = attempt.answers[item.id] ?? null;
        const resource = reviewStudyResource(track, item, selected);
        return {
          id: item.id, prompt: item.prompt, domain: item.domain, options: item.options,
          selected, ...answer(item), ...(resource && { studyResource: resource })
        };
      })
    })
  };
}

export async function expireAttempts(client) {
  await client.query(`UPDATE simulator_attempt SET status = 'expired', finished_at = now(), revision = revision + 1
    WHERE status = 'active' AND mode = 'exam' AND deadline <= clock_timestamp()`);
}

export async function startAttempt(client, tenant, learner, policy, body) {
  const { mode, count, replaceId, track = 'isc2-cc', tier = 'free' } = body;
  if (tier !== 'free' && tier !== 'subscription') throw new RequestError(400, 'Invalid exam tier.');
  if (typeof track !== 'string') throw new RequestError(404, 'Certification unavailable.');
  if (mode !== 'exam' && mode !== 'study') throw new RequestError(400, 'Invalid mode.');
  const requiresSubscription = tier === 'subscription';
  if (requiresSubscription) await requireSubscription(client);
  const originalRules = trackPolicy(policy, track, tier, requiresSubscription);
  if (!originalRules) throw new RequestError(404, 'Certification unavailable.');
  const pool = await managedBank(client, track, tier);
  const rules = restrictCounts(originalRules, pool.length);
  if (!rules[mode]) throw new RequestError(403, 'This practice mode is unavailable for your membership.');
  if (mode === 'study' && (!Number.isInteger(count) || count < 1 || count > rules.studyLimit)) {
    throw new RequestError(400, `Choose between 1 and ${rules.studyLimit} questions.`);
  }
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1 || chr(58) || $2, 0))", [tenant, learner]);
  await expireAttempts(client);
  if (mode === 'exam') {
    const { rows: [active] } = await client.query(
      "SELECT * FROM simulator_attempt WHERE mode = 'exam' AND status = 'active' FOR UPDATE"
    );
    const activeRules = active && trackPolicy(policy, active.track, active.requires_subscription ? 'subscription' : 'free',
      active.requires_subscription);
    if (activeRules?.exam && active.id !== replaceId) {
      if (active.track !== track || active.requires_subscription !== requiresSubscription) throw new RequestError(409, 'Resume or abandon your active exam in its certification before starting this one.');
      if (active.requires_subscription) await requireSubscription(client);
      return present(active);
    }
    if (active) {
      await client.query(`UPDATE simulator_attempt SET
        status = CASE WHEN deadline <= clock_timestamp() THEN 'expired' ELSE 'abandoned' END,
        finished_at = now(), revision = revision + 1 WHERE id = $1`, [active.id]);
    }
  }

  const selected = selectFromBank(pool, mode === 'exam' ? rules.examCount : count, tier, mode);
  const { rows } = await client.query(`INSERT INTO simulator_attempt
      (id, tenant, learner, mode, status, deadline, questions, track, requires_subscription, passing_score)
    VALUES ($1, $2, $3, $4, 'active', CASE WHEN $4 = 'exam' THEN now() + make_interval(mins => $5) END, $6, $7, $8, $9)
    RETURNING *`,
    [randomUUID(), tenant, learner, mode, rules.examMinutes, JSON.stringify(selected), track, requiresSubscription, policy.certifications?.[track]?.passingScore ?? 70]);
  return present(rows[0]);
}

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

async function requireSubscription(client) {
  if (!await hasPaidExamAccess(client)) throw new RequestError(403, 'A subscription is required for this certification.');
}

export async function loadAttempt(client, id, { policy, abandoning = false } = {}) {
  if (typeof id !== 'string' || !uuid.test(id)) throw new RequestError(404, 'Attempt unavailable.');
  const { rows } = await client.query('SELECT * FROM simulator_attempt WHERE id = $1 FOR UPDATE', [id]);
  if (!rows.length) throw new RequestError(404, 'Attempt unavailable.');
  const attempt = rows[0];
  if (attempt.requires_subscription) await requireSubscription(client);
  if (attempt.status === 'active' && attempt.deadline && attempt.deadline.getTime() <= Date.now()) {
    const result = await client.query(`UPDATE simulator_attempt SET status = 'expired', finished_at = now(),
      revision = revision + 1 WHERE id = $1 RETURNING *`, [id]);
    return result.rows[0];
  }
  if (policy && attempt.status === 'active' && !abandoning &&
    !trackPolicy(policy, attempt.track, attempt.requires_subscription ? 'subscription' : 'free', attempt.requires_subscription)?.[attempt.mode]) {
    throw new RequestError(403, 'This practice mode is unavailable for your membership.');
  }
  return attempt;
}

export async function changeAttempt(client, body, policy) {
  const attempt = await loadAttempt(client, body.id, { policy, abandoning: body.operation === 'abandon' });
  if (attempt.status !== 'active') return present(attempt);
  if (body.revision !== attempt.revision) throw new RequestError(409, 'The attempt changed. Reopen it to continue.');
  const question = attempt.questions[attempt.cursor];
  const { operation, value } = body;
  const revealed = attempt.revealed.includes(question.id);

  switch (operation) {
    case 'answer':
    case 'change-answer': {
      const recorded = Object.hasOwn(attempt.answers, question.id);
      if (attempt.mode === 'exam' && recorded !== (operation === 'change-answer')) {
        throw new RequestError(400, recorded ? 'Use Change answer to revise the recorded answer.' : 'Choose an answer first.');
      }
      if (!Number.isInteger(value) || value < 0 || value >= question.options.length || revealed) {
        throw new RequestError(400, 'That answer cannot be saved.');
      }
      attempt.answers[question.id] = value;
      break;
    }
    case 'move':
      if (!Number.isInteger(value) || value < 0 || value >= attempt.questions.length) {
        throw new RequestError(400, 'Question unavailable.');
      }
      if (attempt.mode === 'exam' && value === attempt.cursor + 1 && !Object.hasOwn(attempt.answers, question.id)
        && !attempt.flags.includes(attempt.questions[value].id)) {
        throw new RequestError(400, 'Choose an answer before continuing.');
      }
      if (attempt.mode === 'exam' && value > attempt.cursor + 1 && !attempt.flags.includes(attempt.questions[value].id)) {
        throw new RequestError(400, 'Question unavailable.');
      }
      attempt.cursor = value;
      break;
    case 'flag':
      if (attempt.mode !== 'exam') throw new RequestError(400, 'Flags are available in exams.');
      attempt.flags = attempt.flags.includes(question.id)
        ? attempt.flags.filter(id => id !== question.id)
        : [...attempt.flags, question.id];
      break;
    case 'save':
      if (attempt.mode !== 'exam') throw new RequestError(400, 'Only exams can be saved.');
      break;
    case 'reveal':
      if (attempt.mode !== 'study') throw new RequestError(400, 'Answers are revealed after submission.');
      if (!revealed) attempt.revealed.push(question.id);
      break;
    case 'submit':
      if (attempt.mode !== 'exam' || Object.keys(attempt.answers).length < attempt.questions.length) {
        throw new RequestError(400, 'Answer each exam question before submitting.');
      }
      attempt.status = 'submitted';
      break;
    case 'abandon':
      if (attempt.mode !== 'exam') throw new RequestError(400, 'Only exams can be abandoned.');
      attempt.status = 'abandoned';
      break;
    default:
      throw new RequestError(400, 'Invalid attempt action.');
  }

  const timing = attempt.question_timing_ms;
  if (attempt.mode === 'exam' && body.timingMs !== undefined) {
    if (!Number.isSafeInteger(body.timingMs) || body.timingMs < 0) {
      throw new RequestError(400, 'Question timing must be a nonnegative number of milliseconds.');
    }
    const recorded = Object.values(timing).reduce((total, value) => total + value, 0);
    const budget = Math.min(Date.now(), attempt.deadline.getTime()) - attempt.started_at.getTime() - recorded;
    const duration = Math.min(body.timingMs, budget);
    if (duration > 0) timing[question.id] = (timing[question.id] ?? 0) + duration;
  }

  const { rows } = await client.query(`UPDATE simulator_attempt SET
      status = CASE WHEN deadline <= statement_timestamp() THEN 'expired' ELSE $2 END,
      cursor = CASE WHEN deadline <= statement_timestamp() THEN cursor ELSE $3 END,
      answers = CASE WHEN deadline <= statement_timestamp() THEN answers ELSE $4::jsonb END,
      flags = CASE WHEN deadline <= statement_timestamp() THEN flags ELSE $5::jsonb END,
      revealed = CASE WHEN deadline <= statement_timestamp() THEN revealed ELSE $6::jsonb END,
      question_timing_ms = CASE WHEN deadline <= statement_timestamp() THEN question_timing_ms ELSE $7::jsonb END,
      finished_at = CASE WHEN $2 <> 'active' OR deadline <= statement_timestamp() THEN statement_timestamp() ELSE NULL END,
      revision = revision + 1
    WHERE id = $1 RETURNING *`, [
    attempt.id, attempt.status, attempt.cursor, JSON.stringify(attempt.answers),
    JSON.stringify(attempt.flags), JSON.stringify(attempt.revealed), JSON.stringify(timing)
  ]);
  return present(rows[0]);
}

export async function history(client) {
  await expireAttempts(client);
  const { rows } = await client.query("SELECT * FROM simulator_attempt WHERE mode = 'exam' ORDER BY started_at DESC LIMIT 50");
  return rows.map(row => ({
    id: row.id, track: row.track, status: row.status, score: score(row), count: row.questions.length, startedAt: row.started_at
  }));
}
