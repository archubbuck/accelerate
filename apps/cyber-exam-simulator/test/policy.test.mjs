import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catalogFor, policyFor, tenants } from '../server/catalog.mjs';
import { present, sampleQuestions } from '../server/attempts.mjs';
import { questions } from '../server/questions.mjs';
import { summarize } from '../server/reporting.mjs';
import { newSession, previewEnabled, readSession } from '../server/session.mjs';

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
  assert.equal(report.averageSeconds, 60);
  assert.equal(report.passed, 0);
  assert.equal(report.missed[0].id, set[1].id);
  assert.equal(summarize([]).completed, 0);
});
