import { randomInt, randomUUID } from 'node:crypto';
import { questions } from './questions.mjs';

export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function sampleQuestions(count) {
  const pool = [...questions];
  for (let index = 0; index < count; index++) {
    const other = randomInt(index, pool.length);
    [pool[index], pool[other]] = [pool[other], pool[index]];
  }
  return pool.slice(0, count);
}

function score(attempt) {
  if (!['submitted', 'expired'].includes(attempt.status) || attempt.mode !== 'exam') return null;
  return attempt.questions.filter(question => attempt.answers[question.id] === question.correct).length;
}

export function present(attempt) {
  const current = attempt.questions[attempt.cursor];
  const review = score(attempt);
  const mayReveal = review !== null || attempt.revealed.includes(current.id);
  const answer = ({ correct, explanation, reference }) => ({ correct, explanation, reference });
  return {
    id: attempt.id,
    mode: attempt.mode,
    status: attempt.status,
    cursor: attempt.cursor,
    count: attempt.questions.length,
    deadline: attempt.deadline,
    answered: Object.keys(attempt.answers).length,
    flagged: attempt.questions.flatMap((item, index) => attempt.flags.includes(item.id) ? [index] : []),
    revision: attempt.revision,
    startedAt: attempt.started_at,
    finishedAt: attempt.finished_at,
    score: review,
    question: {
      id: current.id, prompt: current.prompt, domain: current.domain, options: current.options,
      selected: attempt.answers[current.id] ?? null,
      ...(mayReveal ? answer(current) : {})
    },
    ...(review === null ? {} : {
      review: attempt.questions.map(item => ({
        id: item.id, prompt: item.prompt, domain: item.domain, options: item.options,
        selected: attempt.answers[item.id] ?? null, ...answer(item)
      }))
    })
  };
}

export async function expireAttempts(client) {
  await client.query(`UPDATE simulator_attempt SET status = 'expired', finished_at = now(), revision = revision + 1
    WHERE status = 'active' AND mode = 'exam' AND deadline <= clock_timestamp()`);
}

export async function startAttempt(client, tenant, learner, policy, body) {
  const { mode, count, replaceId } = body;
  if (mode !== 'exam' && mode !== 'study') throw new RequestError(400, 'Invalid mode.');
  if (mode === 'study' && (!Number.isInteger(count) || count < 1 || count > policy.studyLimit)) {
    throw new RequestError(400, `Choose between 1 and ${policy.studyLimit} questions.`);
  }
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1 || chr(58) || $2, 0))", [tenant, learner]);
  await expireAttempts(client);
  if (mode === 'exam') {
    const { rows: [active] } = await client.query(
      "SELECT * FROM simulator_attempt WHERE mode = 'exam' AND status = 'active' FOR UPDATE"
    );
    if (active && active.id !== replaceId) return present(active);
    if (active) {
      await client.query(`UPDATE simulator_attempt SET
        status = CASE WHEN deadline <= clock_timestamp() THEN 'expired' ELSE 'abandoned' END,
        finished_at = now(), revision = revision + 1 WHERE id = $1`, [active.id]);
    }
  }

  const selected = sampleQuestions(mode === 'exam' ? policy.examCount : count);
  const { rows } = await client.query(`INSERT INTO simulator_attempt
      (id, tenant, learner, mode, status, deadline, questions)
    VALUES ($1, $2, $3, $4, 'active', CASE WHEN $4 = 'exam' THEN now() + make_interval(mins => $5) END, $6)
    RETURNING *`,
    [randomUUID(), tenant, learner, mode, policy.examMinutes, JSON.stringify(selected)]);
  return present(rows[0]);
}

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export async function loadAttempt(client, id) {
  if (typeof id !== 'string' || !uuid.test(id)) throw new RequestError(404, 'Attempt unavailable.');
  const { rows } = await client.query('SELECT * FROM simulator_attempt WHERE id = $1 FOR UPDATE', [id]);
  if (!rows.length) throw new RequestError(404, 'Attempt unavailable.');
  const attempt = rows[0];
  if (attempt.status === 'active' && attempt.deadline && attempt.deadline.getTime() <= Date.now()) {
    const result = await client.query(`UPDATE simulator_attempt SET status = 'expired', finished_at = now(),
      revision = revision + 1 WHERE id = $1 RETURNING *`, [id]);
    return result.rows[0];
  }
  return attempt;
}

export async function changeAttempt(client, body) {
  const attempt = await loadAttempt(client, body.id);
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

  const { rows } = await client.query(`UPDATE simulator_attempt SET
      status = CASE WHEN deadline <= clock_timestamp() THEN 'expired' ELSE $2 END,
      cursor = CASE WHEN deadline <= clock_timestamp() THEN cursor ELSE $3 END,
      answers = CASE WHEN deadline <= clock_timestamp() THEN answers ELSE $4::jsonb END,
      flags = CASE WHEN deadline <= clock_timestamp() THEN flags ELSE $5::jsonb END,
      revealed = CASE WHEN deadline <= clock_timestamp() THEN revealed ELSE $6::jsonb END,
      finished_at = CASE WHEN $2 <> 'active' OR deadline <= clock_timestamp() THEN now() ELSE NULL END,
      revision = revision + 1
    WHERE id = $1 RETURNING *`, [
    attempt.id, attempt.status, attempt.cursor, JSON.stringify(attempt.answers),
    JSON.stringify(attempt.flags), JSON.stringify(attempt.revealed)
  ]);
  return present(rows[0]);
}

export async function history(client) {
  await expireAttempts(client);
  const { rows } = await client.query("SELECT * FROM simulator_attempt WHERE mode = 'exam' ORDER BY started_at DESC LIMIT 50");
  return rows.map(row => ({
    id: row.id, status: row.status, score: score(row), count: row.questions.length, startedAt: row.started_at
  }));
}
