import { hasPaidExamAccess } from './billing.mjs';
import { expireAttempts, RequestError, score } from './attempts.mjs';

const attemptLimit = 200;
export const qualificationCount = 3;
const passingScore = 70;
const percent = (part, total) => total ? Math.round(100 * part / total) : 0;

function describe(row) {
  return {
    id: row.id,
    track: row.track,
    finishedAt: row.finished_at,
    status: row.status,
    total: row.questions.length,
    correct: score(row), passingScore: row.passing_score ?? passingScore,
    answered: Object.keys(row.answers).length,
    flags: row.flags.length,
    seconds: Math.max(0, Math.round((row.finished_at - row.started_at) / 1000))
  };
}

export function summarize(rows) {
  const attempts = rows.map(describe);
  const domains = new Map();
  const missed = new Map();
  const months = new Map();
  const timings = new Map();
  let questionsTimed = 0;
  let totalMilliseconds = 0;
  for (const row of rows) {
    const month = row.finished_at.toISOString().slice(0, 7);
    months.set(month, (months.get(month) ?? 0) + 1);
    for (const q of row.questions) {
      const milliseconds = row.question_timing_ms?.[q.id];
      if (Number.isSafeInteger(milliseconds) && milliseconds > 0) {
        const key = `${row.track}:${q.id}`;
        const item = timings.get(key) ?? { id: q.id, track: row.track, domain: q.domain, prompt: q.prompt, count: 0, total: 0 };
        item.count++;
        item.total += milliseconds;
        timings.set(key, item);
        questionsTimed++;
        totalMilliseconds += milliseconds;
      }
      const domain = domains.get(q.domain) ?? { domain: q.domain, total: 0, correct: 0, unanswered: 0 };
      domain.total++;
      if (row.answers[q.id] === q.correct) domain.correct++;
      else {
        if (!Object.hasOwn(row.answers, q.id)) domain.unanswered++;
        const key = `${row.track}:${q.id}`;
        const item = missed.get(key) ?? { id: q.id, track: row.track, prompt: q.prompt, count: 0, attempt: row.id };
        item.count++;
        missed.set(key, item);
      }
      domains.set(q.domain, domain);
    }
  }
  const total = attempts.reduce((sum, row) => sum + row.total, 0);
  const correct = attempts.reduce((sum, row) => sum + row.correct, 0);
  const scores = attempts.map(row => percent(row.correct, row.total));
  return {
    completed: attempts.length,
    passed: scores.filter((value, i) => value >= attempts[i].passingScore).length,
    average: attempts.length ? Math.round(scores.reduce((sum, value) => sum + value, 0) / attempts.length) : 0,
    best: scores.length ? Math.max(...scores) : 0,
    latest: scores.at(0) ?? 0,
    questions: total,
    answered: attempts.reduce((sum, row) => sum + row.answered, 0),
    correct,
    accuracy: percent(correct, total),
    flags: attempts.reduce((sum, row) => sum + row.flags, 0),
    averageSeconds: attempts.length ? Math.round(attempts.reduce((sum, row) => sum + row.seconds, 0) / attempts.length) : 0,
    attempts: attempts.slice(0, 12).map(row => ({
      ...row,
      score: percent(row.correct, row.total),
      accuracy: row.answered ? percent(row.correct, row.answered) : null
    })),
    months: [...months].reverse().map(([month, count]) => ({ month, count })),
    domains: [...domains.values()].map(domain => ({
      ...domain, accuracy: percent(domain.correct, domain.total)
    })).sort((a, b) => a.accuracy - b.accuracy || a.domain.localeCompare(b.domain)),
    missed: [...missed.values()].sort((a, b) => b.count - a.count).slice(0, 5),
    timing: {
      questionsTimed,
      totalMilliseconds,
      averageMilliseconds: questionsTimed ? Math.round(totalMilliseconds / questionsTimed) : 0,
      slowest: [...timings.values()].map(({ total, ...item }) => ({
        ...item, averageMilliseconds: Math.round(total / item.count)
      })).sort((a, b) => b.averageMilliseconds - a.averageMilliseconds).slice(0, 5)
    }
  };
}

export async function progress(client) {
  await expireAttempts(client);
  const entitled = await hasPaidExamAccess(client);
  const { rows } = await client.query(`SELECT * FROM simulator_attempt
    WHERE mode = 'exam' AND status IN ('submitted', 'expired')
      AND ($2 OR NOT requires_subscription)
    ORDER BY finished_at DESC, id DESC LIMIT $1`, [attemptLimit, entitled]);
  const tracks = [...new Set(rows.map(row => row.track))];
  return { all: summarize(rows), byTrack: Object.fromEntries(tracks.map(track => [
    track, summarize(rows.filter(row => row.track === track))
  ])) };
}

function readinessSummary(rows, period) {
  const { average, domains, questions } = summarize(rows);
  const scores = rows.map(row => percent(score(row), row.questions.length));
  const change = (scores[0] ?? 0) - (scores.at(-1) ?? 0);
  const trend = scores.length < qualificationCount ? 'Insufficient data'
    : change >= 5 ? 'Improving' : change <= -5 ? 'Declining' : 'Stable';
  return {
    period, average, threshold: passingScore, questions, domains, trend, attemptCount: rows.length,
    readiness: rows.length === 0 ? 'Insufficient data' : average >= passingScore ? 'On target' : 'More practice recommended'
  };
}

export async function saveReadiness(client, tenant, learner, track, source) {
  const { rows } = await client.query(`SELECT * FROM simulator_attempt
    WHERE track = $1 AND mode = 'exam' AND status = 'submitted'
      AND finished_at <= (SELECT finished_at FROM simulator_attempt WHERE id = $2)
    ORDER BY finished_at DESC, id DESC LIMIT $3`, [track, source, qualificationCount]);
  if (rows.length < qualificationCount || rows[0].id !== source) return;

  const entitled = await hasPaidExamAccess(client);
  const { rows: history } = await client.query(`WITH cutoff AS (
      SELECT finished_at FROM simulator_attempt WHERE id = $1
    )
    SELECT a.mode, a.status, a.track, a.questions, a.answers, a.flags, a.started_at, a.finished_at,
      a.finished_at >= cutoff.finished_at - interval '30 days' AS in_period
    FROM simulator_attempt AS a CROSS JOIN cutoff
    WHERE a.mode = 'exam' AND a.status = 'submitted' AND a.finished_at <= cutoff.finished_at
      AND ($3 OR NOT a.requires_subscription)
    ORDER BY a.finished_at DESC, a.id DESC LIMIT $2`, [source, attemptLimit + 1, entitled]);
  const all = history.slice(0, attemptLimit);
  const recent = all.filter(row => row.in_period);
  const snapshot = {
    version: 2,
    ...readinessSummary(rows, `Latest ${qualificationCount} submitted exams`),
    global: {
      all: readinessSummary(all, history.length > attemptLimit ? `Latest ${attemptLimit} submitted exams` : 'All history'),
      recent: readinessSummary(recent, history[attemptLimit]?.in_period ? `Last 30 days, latest ${attemptLimit} exams` : 'Last 30 days')
    }
  };
  await client.query(`INSERT INTO simulator_readiness_report (tenant, learner, track, source_attempt, snapshot)
    VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`, [tenant, learner, track, source, JSON.stringify(snapshot)]);
}

function reportWithDetails(report) {
  const { snapshot } = report;
  return { ...report, snapshot: {
    ...snapshot,
    period: snapshot.period ?? `Latest ${snapshot.attemptCount} submitted exams`,
    questions: snapshot.questions ?? snapshot.domains.reduce((total, domain) => total + domain.total, 0),
    trend: snapshot.trend ?? 'Not recorded'
  } };
}

export async function loadReadinessReport(client, id, variant = 'certification') {
  if (typeof id !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)
    || !['certification', 'all', 'recent'].includes(variant)) {
    throw new RequestError(404, 'That readiness report is unavailable.');
  }
  const { rows: [report] } = await client.query(`SELECT track, created_at AS "createdAt", snapshot
    FROM simulator_readiness_report WHERE source_attempt = $1`, [id]);
  const snapshot = variant === 'certification' ? (report && reportWithDetails(report).snapshot) : report?.snapshot.global?.[variant];
  if (!snapshot) throw new RequestError(404, 'That readiness report is unavailable.');
  return { ...report, snapshot, variant };
}

export async function readiness(client, policy) {
  const { rows: reports } = await client.query(`SELECT source_attempt AS id, track, created_at AS "createdAt", snapshot
    FROM simulator_readiness_report ORDER BY created_at DESC, source_attempt DESC LIMIT 50`);
  const { rows: counts } = await client.query(`SELECT track, count(*)::int AS count
    FROM simulator_attempt WHERE mode = 'exam' AND status = 'submitted' GROUP BY track`);
  return { eligible: policy.readiness, required: qualificationCount, counts, reports: reports.map(reportWithDetails) };
}
