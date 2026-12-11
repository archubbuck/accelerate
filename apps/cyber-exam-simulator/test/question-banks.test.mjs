import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sampleQuestions } from '../server/attempts.mjs';
import { policyFor, tenants, trackPolicy } from '../server/catalog.mjs';
import { sampleBank, subscriptionBank } from '../server/exam-content.mjs';

const blueprints = [
  { track: 'comptia-cloud', sizes: [21, 17, 15, 17, 9, 11], objectives: [11, 5, 4, 6, 4, 3] },
  { track: 'comptia-security', sizes: [11, 20, 16, 25, 18], objectives: [4, 5, 4, 9, 6] }
];

test('subscriber banks contain distinct reviewed items across the published objectives', t => {
  t.mock.property(process, 'env', { VERCEL_ENV: 'preview' });
  const usedStems = new Set();
  const usedIds = new Set();
  const normalize = text => text.toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const { track, sizes, objectives } of blueprints) {
    const sample = sampleBank(track);
    assert.equal(sample.length, 5);
    const bank = subscriptionBank(track);
    assert.equal(bank.length, 90);
    const byDomain = Map.groupBy(bank, item => item.domain);
    assert.deepEqual([...byDomain.values()].map(items => items.length), sizes);
    assert.deepEqual([...byDomain.values()].map(items => new Set(items.map(item => item.objective)).size), objectives);

    for (const item of [...sample, ...bank]) {
      assert.ok(item.domain && item.prompt.trim().length >= 30);
      assert.ok(!usedStems.has(normalize(item.prompt)), item.id);
      assert.ok(!usedIds.has(item.id), item.id);
      usedStems.add(normalize(item.prompt));
      usedIds.add(item.id);
      assert.equal(item.options.length, 4, item.id);
      assert.equal(new Set(item.options.map(normalize)).size, 4, item.id);
      assert.ok(item.options.every(option => option.trim().length > 1), item.id);
      assert.ok(Number.isInteger(item.correct) && item.options[item.correct], item.id);
      assert.ok(item.explanation.trim().length >= 35, item.id);
    }
    assert.ok(bank.every(item => /^[1-6]\.\d{1,2}$/.test(item.objective)));
    const keyPositions = [...Map.groupBy(bank, item => item.correct).values()].map(items => items.length);
    assert.ok(keyPositions.every(size => size === 22 || size === 23));
  }
});

test('Preview timed exams preserve tenant limits and every domain while production retains samples', t => {
  t.mock.property(process, 'env', { VERCEL_ENV: 'preview' });
  for (const { track, sizes } of blueprints) {
    const basic = trackPolicy(policyFor(tenants['basic-lab']), track, 'subscription');
    assert.deepEqual([basic.examCount, basic.examMinutes], [90, 90]);
    const trial = trackPolicy(policyFor(tenants['trial-lab']), track, 'subscription');
    assert.deepEqual([trial.examCount, trial.examMinutes], [10, 20]);
    const shorter = sampleQuestions(trial.examCount, track, 'subscription', 'exam');
    assert.equal(new Set(shorter.map(question => question.id)).size, 10);
    assert.equal(new Set(shorter.map(question => question.domain)).size, sizes.length);
    const full = sampleQuestions(basic.examCount, track, 'subscription', 'exam');
    assert.equal(new Set(full.map(question => question.id)).size, 90);
  }
  process.env.VERCEL_ENV = 'production';
  for (const { track } of blueprints) {
    assert.equal(subscriptionBank(track).length, 0);
    assert.equal(sampleBank(track).length, 5);
  }
});
