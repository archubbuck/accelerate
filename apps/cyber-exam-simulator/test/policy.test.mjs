import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { catalogFor, policyFor, tenants } from '../server/catalog.mjs';
import { present, sampleQuestions } from '../server/attempts.mjs';
import { questions } from '../server/questions.mjs';
import { summarize } from '../server/reporting.mjs';
import { newSession, newStaffSession, previewEnabled, readSession, readStaffPrincipal, readStaffSession } from '../server/session.mjs';
import { QuestionTimer } from '../shared/question-timer.mjs';

test('trial and overlapping grants resolve independent study and exam limits', () => {
  assert.deepEqual(policyFor(tenants['trial-lab']), {
    examCount: 10, examMinutes: 20, studyLimit: 10, readiness: false, networkStudy: false, networkExam: false
  });
  assert.deepEqual(policyFor(tenants['basic-lab']), {
    examCount: 100, examMinutes: 120, studyLimit: 100, readiness: true, networkStudy: true, networkExam: false
  });
});

test('the fixture bank supports a full-length attempt without duplicate IDs', () => {
  const selected = sampleQuestions(100);
  assert.equal(new Set(selected.map(item => item.id)).size, 100);
  assert.equal(new Set(selected.map(item => item.domain)).size, 5);
});

test('active exam responses withhold answer keys and unscored attempts remain unscored', () => {
  const question = questions[0];
  const active = { id: 'test', mode: 'exam', status: 'active', cursor: 0, questions: [question],
    answers: { [question.id]: question.correct }, flags: [], revealed: [], revision: 1 };
  assert.equal(present(active).question.correct, undefined);
  assert.equal(present(active).review, undefined);
  assert.equal(present({ ...active, status: 'abandoned' }).score, null);
  const submitted = present({ ...active, status: 'submitted' });
  assert.equal(submitted.score, 1);
  assert.equal(submitted.review[0].correct, question.correct);
});

test('scored review preserves choices and supplies resources for missed questions across exam tracks', () => {
  const policy = policyFor(tenants['basic-lab']);
  for (const track of catalogFor(policy).filter(track => track.exam)) {
    const items = sampleQuestions(track.examCount, track.id);
    const [wrong, right] = items;
    const attempt = { id: 'test', mode: 'exam', track: track.id, status: 'active', cursor: 0, questions: items,
      answers: { [wrong.id]: (wrong.correct + 1) % wrong.options.length, [right.id]: right.correct },
      flags: [], revealed: [], revision: 1 };
    assert.equal(present(attempt).question.studyResource, undefined);
    assert.equal(present(attempt).review, undefined);

    const { review } = present({ ...attempt, status: 'expired' });
    assert.deepEqual(review.map(item => item.options), items.map(item => item.options));
    assert.equal(review[0].selected, attempt.answers[wrong.id]);
    assert.equal(review[0].correct, wrong.correct);
    assert.equal(review[1].studyResource, undefined);
    assert.equal(review[2].selected, null);
    for (const [index, item] of review.entries()) {
      if (index === 1) continue;
      assert.ok(item.studyResource.title, track.id);
      assert.equal(new URL(item.studyResource.url).protocol, 'https:', track.id);
    }
  }
});

test('preview cookies are authenticated and bound to a tenant; preview auth is disabled in production', t => {
  const env = { ...process.env };
  t.after(() => { process.env = env; });
  process.env.EXAM_SESSION_SECRET = 'a'.repeat(32);
  process.env.EXAM_PREVIEW_ENABLED = '1';
  process.env.VERCEL_ENV = 'preview';
  assert.equal(previewEnabled(), true);
  const { cookie, learner } = newSession('trial-lab', true);
  const header = cookie.split(';')[0];
  assert.equal(readSession(header, 'trial-lab'), learner);
  assert.equal(readSession(header, 'basic-lab'), null);
  assert.equal(readSession(header.replace('exam_trial_lab', 'exam_basic_lab'), 'basic-lab'), null);
  assert.equal(readSession(header + 'bad', 'trial-lab'), null);
  process.env.VERCEL_ENV = 'production';
  assert.equal(previewEnabled(), false);
});


test('staff sessions are separate from learner sessions and expire on account rotation', t => {
  const id = randomUUID();
  const token = randomBytes(32).toString('base64url');
  const tokenHash = secret => createHash('sha256').update(secret).digest('hex');
  t.mock.method(Date, 'now', () => 1_800_000_000_000);
  const previous = { ...process.env };
  t.after(() => {
    for (const name of ['EXAM_SESSION_SECRET', 'EXAM_SUPPORT_STAFF_PREVIEW']) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
  });
  process.env.EXAM_SESSION_SECRET = 'preview-signing-key-that-is-long-enough';
  process.env.EXAM_SUPPORT_STAFF_PREVIEW = JSON.stringify({ 'trial-lab': [{ id, tokenHash: tokenHash(token) }] });
  const cookie = newStaffSession('trial-lab', token, true);
  assert.match(cookie, /HttpOnly; SameSite=Strict; Max-Age=28800; Secure$/);
  assert.equal(readStaffSession(cookie, 'trial-lab'), id);
  assert.deepEqual(readStaffPrincipal(cookie, 'trial-lab').permissions, ['support.read', 'support.update', 'feedback.review']);
  process.env.EXAM_SUPPORT_STAFF_PREVIEW = JSON.stringify({ 'trial-lab': [{ id, tokenHash: tokenHash(token), role: 'admin' }] });
  assert.equal(readStaffPrincipal(cookie, 'trial-lab'), null);
  const adminCookie = newStaffSession('trial-lab', token, true);
  assert.deepEqual(readStaffPrincipal(adminCookie, 'trial-lab').permissions, ['admin.dashboard.read', 'admin.users.read', 'admin.users.invite', 'admin.users.manage', 'admin.certifications.read', 'admin.certifications.manage', 'admin.roles.manage', 'admin.questions.manage', 'support.read', 'support.update', 'feedback.review']);
  process.env.EXAM_SUPPORT_STAFF_PREVIEW = JSON.stringify({ 'trial-lab': [{ id, tokenHash: tokenHash(token) }] });
  assert.equal(readStaffPrincipal(adminCookie, 'trial-lab'), null);

  assert.equal(readStaffSession(cookie.replace('support_staff_trial_lab', 'support_staff_basic_lab'), 'basic-lab'), null);
  assert.equal(readSession(cookie.replace('support_staff_trial_lab', 'exam_trial_lab'), 'trial-lab'), null);
  assert.equal(newStaffSession('basic-lab', token, true), null);
  const learner = newSession('trial-lab', true);
  assert.equal(readStaffSession(learner.cookie.replace('exam_trial_lab', 'support_staff_trial_lab'), 'trial-lab'), null);
  process.env.EXAM_SUPPORT_STAFF_PREVIEW = JSON.stringify({
    'trial-lab': [{ id, tokenHash: tokenHash(randomBytes(32).toString('base64url')) }]
  });
  assert.equal(readStaffSession(cookie, 'trial-lab'), null);
  assert.equal(newStaffSession('trial-lab', token, true), null);
});

test('catalog lists all eight certifications and gates Network+ separately by mode', () => {
  for (const [name, basic] of [['trial-lab', false], ['basic-lab', true]]) {
    const catalog = catalogFor(policyFor(tenants[name]));
    assert.equal(catalog.length, 8);
    assert.equal(catalog.filter(track => track.exam).length, 7);
    const network = catalog.find(track => track.id === 'comptia-network');
    assert.equal(network.exam, false);
    assert.equal(network.study, basic);
    for (const track of catalog.filter(item => item.sample && item.study)) {
      assert.equal(sampleQuestions(track.studyLimit, track.id).length, track.studyLimit);
    }
  }
});

test('progress separates answered and correct totals, with scored misses and elapsed time', () => {
  const set = questions.slice(0, 2);
  const row = {
    id: 'attempt', track: 'isc2-cc', mode: 'exam', status: 'expired',
    started_at: new Date('2026-12-10T00:00:00Z'), finished_at: new Date('2026-12-10T00:01:00Z'),
    questions: set, answers: { [set[0].id]: set[0].correct }, flags: [set[1].id]
  };
  const report = summarize([row]);
  assert.equal(report.completed, 1);
  assert.equal(report.questions, 2);
  assert.equal(report.answered, 1);
  assert.equal(report.correct, 1);
  assert.equal(report.accuracy, 50);
  assert.equal(report.attempts[0].score, 50);
  assert.equal(report.attempts[0].accuracy, 100);
  assert.equal(report.averageSeconds, 60);
  assert.equal(report.passed, 0);
  assert.equal(report.missed[0].id, set[1].id);
  const unanswered = summarize([{ ...row, answers: {} }]).attempts[0];
  assert.equal(unanswered.score, 0);
  assert.equal(unanswered.accuracy, null);
  assert.equal(summarize([]).completed, 0);
});

test('question time accumulates across visible segments and resets after saving', () => {
  let time = 1000;
  const timer = new QuestionTimer(() => time);
  timer.setRunning(true);
  time += 1500;
  timer.setRunning(false);
  time += 30_000;
  timer.setRunning(false);
  assert.equal(timer.milliseconds, 1500);
  timer.setRunning(true);
  time += 250;
  timer.setRunning(true);
  time += 250;
  timer.setRunning(false);
  assert.equal(timer.milliseconds, 2000);
  timer.reset();
  assert.equal(timer.milliseconds, 0);
});

test('question timing aggregates recorded observations without counting older untimed attempts', () => {
  const set = questions.slice(0, 3);
  const [first, second] = set;
  const row = {
    id: 'timed', track: 'isc2-cc', mode: 'exam', status: 'submitted',
    started_at: new Date('2026-12-10T00:00:00Z'), finished_at: new Date('2026-12-10T00:01:00Z'),
    questions: set, answers: {}, flags: []
  };
  const report = summarize([
    { ...row, question_timing_ms: { [first.id]: 7000, [second.id]: 1000 } },
    { ...row, id: 'repeated', question_timing_ms: { [first.id]: 3000 } },
    { ...row, id: 'untimed' }
  ]);
  assert.equal(report.completed, 3);
  assert.equal(report.timing.questionsTimed, 3);
  assert.equal(report.timing.totalMilliseconds, 11_000);
  assert.equal(report.timing.averageMilliseconds, 3667);
  assert.deepEqual(report.timing.slowest.map(item => [item.id, item.count, item.averageMilliseconds]),
    [[first.id, 2, 5000], [second.id, 1, 1000]]);
  assert.deepEqual(summarize([row]).timing, {
    questionsTimed: 0, totalMilliseconds: 0, averageMilliseconds: 0, slowest: []
  });
});

test('frequently missed questions point to the latest miss for each certification', () => {
  const [question] = questions;
  const row = {
    mode: 'exam', started_at: new Date('2026-12-09T00:00:00Z'), finished_at: new Date('2026-12-10T00:00:00Z'),
    questions: [question], flags: []
  };
  const { missed } = summarize([
    { ...row, id: 'latest-correct', status: 'submitted', track: 'isc2-cc', answers: { [question.id]: question.correct } },
    { ...row, id: 'latest-miss', status: 'expired', track: 'isc2-cc', answers: {} },
    { ...row, id: 'older-miss', status: 'submitted', track: 'isc2-cc', answers: { [question.id]: (question.correct + 1) % 4 } },
    { ...row, id: 'other-track', status: 'expired', track: 'comptia-cloud', answers: {} }
  ]);
  assert.deepEqual(missed.map(({ id, track, count, attempt }) => [id, track, count, attempt]), [
    [question.id, 'isc2-cc', 2, 'latest-miss'],
    [question.id, 'comptia-cloud', 1, 'other-track']
  ]);
});
