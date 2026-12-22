import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PDFDocument } from 'pdf-lib';
import { renderExamPdf, renderReadinessPdf } from '../server/exam-report.mjs';
import { sendToProvider } from '../server/report-email.mjs';
import { questions } from '../server/questions.mjs';

test('a full exam produces a deterministic, paginated PDF from the scored review', async () => {
  const report = {
    certification: 'ISC2 Certified in Cybersecurity',
    organization: 'Northline Security',
    startedAt: '2026-12-10T00:00:00Z',
    finishedAt: '2026-12-10T00:04:30Z',
    status: 'submitted',
    count: questions.length,
    score: questions.length - 1,
    review: questions.map((item, index) => ({ ...item, selected: index ? item.correct : null }))
  };
  const bytes = await renderExamPdf(report);
  assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
  const parsed = await PDFDocument.load(bytes);
  assert.equal(parsed.getTitle(), 'ISC2 Certified in Cybersecurity exam report');
  assert.equal(parsed.getAuthor(), 'Northline Security');
  assert.ok(parsed.getPageCount() > 10);
  assert.deepEqual(await renderExamPdf(report), bytes);
});

test('a readiness PDF uses the stored scope, report date, and summary', async () => {
  const report = {
    track: 'isc2-cc', variant: 'recent', createdAt: '2026-12-10T00:04:30Z',
    snapshot: {
      period: 'Last 30 days', readiness: 'On target', average: 87, attemptCount: 3, questions: 30,
      trend: 'Improving', threshold: 70, domains: [{ domain: 'Security principles', accuracy: 90, correct: 9, total: 10 }]
    }
  };
  const bytes = await renderReadinessPdf(report, 'Northline Security');
  const parsed = await PDFDocument.load(bytes);
  assert.equal(parsed.getTitle(), 'All certifications readiness report');
  assert.equal(parsed.getAuthor(), 'Northline Security');
  assert.equal(parsed.getCreationDate().toISOString(), '2026-12-10T00:04:30.000Z');
  assert.equal(parsed.getPageCount(), 1);
  assert.deepEqual(await renderReadinessPdf(report, 'Northline Security'), bytes);
});

test('the delivery adapter submits the original attachment and a stable idempotency key', async t => {
  const previous = process.env.EXAM_REPORT_FROM;
  process.env.EXAM_REPORT_FROM = 'Practice <practice@example.invalid>';
  t.after(() => {
    if (previous === undefined) delete process.env.EXAM_REPORT_FROM;
    else process.env.EXAM_REPORT_FROM = previous;
  });
  const message = {
    attempt: 'attempt-id', recipient: 'learner@example.invalid', subject: 'Exam report',
    body: 'Attached.', attachment: Buffer.from('%PDF-fixture')
  };
  const reference = await sendToProvider(message, async (url, request) => {
    assert.equal(url, 'https://api.resend.com/emails');
    assert.equal(request.headers['Idempotency-Key'], 'exam-report/attempt-id');
    const body = JSON.parse(request.body);
    assert.deepEqual(body.to, [message.recipient]);
    assert.equal(body.attachments[0].filename, 'exam-report-attempt-id.pdf');
    assert.deepEqual(Buffer.from(body.attachments[0].content, 'base64'), message.attachment);
    return new Response(JSON.stringify({ id: 'mock-provider-receipt' }));
  });
  assert.equal(reference, 'mock-provider-receipt');
});
