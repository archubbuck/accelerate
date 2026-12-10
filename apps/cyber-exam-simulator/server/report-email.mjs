import { RequestError } from './attempts.mjs';
import { scoped } from './database.mjs';
import { loadExamReport, renderExamPdf, reportFilename } from './exam-report.mjs';

function mailConfig(tenant) {
  const channel = process.env.EXAM_REPORT_MAIL_MODE ?? 'capture';
  if (channel === 'capture') return { channel, recipient: `learner@${tenant}.example.invalid` };

  let recipients;
  try {
    recipients = JSON.parse(process.env.EXAM_REPORT_MAILBOXES ?? '{}');
  } catch {
    throw new RequestError(503, 'Report email delivery is not configured.');
  }
  const recipient = recipients?.[tenant];
  if (channel !== 'resend' || !process.env.EXAM_REPORT_FROM || !process.env.RESEND_API_KEY
    || typeof recipient !== 'string' || !/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(recipient)) {
    throw new RequestError(503, 'Report email delivery is not configured.');
  }
  return { channel, recipient };
}

export async function sendToProvider(message, send = fetch) {
  const response = await send('https://api.resend.com/emails', {
    method: 'POST',
    signal: AbortSignal.timeout(8000),
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': `exam-report/${message.attempt}`
    },
    body: JSON.stringify({
      from: process.env.EXAM_REPORT_FROM,
      to: [message.recipient],
      subject: message.subject,
      text: message.body,
      attachments: [{ filename: reportFilename(message.attempt), content: message.attachment.toString('base64') }]
    })
  });
  if (!response.ok) throw new Error('Mail provider rejected the request');
  const data = await response.json();
  if (!data.id) throw new Error('Mail provider did not return a receipt');
  return data.id;
}

const receipt = row => ({
  status: row.channel === 'capture' ? 'captured' : 'accepted',
  ...(row.channel === 'capture' ? { recipient: row.recipient, filename: reportFilename(row.attempt) } : {})
});

export async function deliverReport(tenant, learner, id, organization) {
  const config = mailConfig(tenant);
  await scoped(tenant, learner, async client => {
    const report = await loadExamReport(client, id, organization);
    const existing = await client.query('SELECT 1 FROM simulator_report_email WHERE attempt = $1', [id]);
    if (existing.rows.length) return;
    const attachment = await renderExamPdf(report);
    const subject = `${report.certification} exam report`;
    const body = `Your ${report.certification} exam report from ${organization} is attached. Score: ${report.score}/${report.count}.`;
    await client.query(`INSERT INTO simulator_report_email
      (tenant, learner, attempt, channel, recipient, subject, body, attachment, accepted_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CASE WHEN $4 = 'capture' THEN now() END)
      ON CONFLICT DO NOTHING`, [tenant, learner, id, config.channel, config.recipient, subject, body, attachment]);
  });
  return scoped(tenant, learner, async client => {
    const { rows: [row] } = await client.query('SELECT * FROM simulator_report_email WHERE attempt = $1 FOR UPDATE', [id]);
    if (row.accepted_at) return receipt(row);
    const idempotencyWindow = 23 * 60 * 60 * 1000;
    if (row.channel !== config.channel || row.recipient !== config.recipient
      || Date.now() - row.created_at.getTime() >= idempotencyWindow) {
      throw new RequestError(409, 'This delivery could not be retried safely.');
    }
    let providerRef;
    try {
      providerRef = await sendToProvider(row);
    } catch {
      throw new RequestError(502, 'Email delivery could not be confirmed. Try again shortly.');
    }
    await client.query(`UPDATE simulator_report_email
      SET provider_reference = $2, accepted_at = now() WHERE attempt = $1`, [id, providerRef]);
    return receipt(row);
  });
}

export async function capturedAttachment(client, id, organization) {
  await loadExamReport(client, id, organization);
  const { rows: [row] } = await client.query(`SELECT attachment FROM simulator_report_email
    WHERE attempt = $1 AND channel = 'capture' AND accepted_at IS NOT NULL`, [id]);
  if (!row) throw new RequestError(404, 'A captured email attachment is unavailable.');
  return row.attachment;
}
