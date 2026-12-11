import { scoped } from './database.mjs';
import { sendResend } from './resend.mjs';
import {
  productionCanaryChannel, productionCanaryEnvelope, productionSupportCanary, verifiedSupportCanary
} from './production-support-canary.mjs';
import {
  productionLiveChannel, productionLiveEnvelope, productionSupportLive, verifiedSupportRecipient
} from './production-support-mail.mjs';

export function queueSupportMail(client, ticket, kind, sourceId, { canary = null, replyRecipient = null } = {}) {
  const production = process.env.VERCEL_ENV === 'production';
  const live = production ? productionSupportLive(ticket.tenant) : null;
  const envelope = live ? productionLiveEnvelope(live, ticket, kind, replyRecipient)
    : production ? productionCanaryEnvelope(canary, ticket, kind) : null;
  if (production && !envelope) return;
  return client.query(`
    INSERT INTO simulator_support_mail (id, tenant, learner, ticket_id, reference, kind, envelope)
    VALUES ($1, $2, $3, $4, $5, $6, $7)
  `, [`support/${kind}/${sourceId}`, ticket.tenant, ticket.learner, ticket.id, ticket.reference, kind,
    envelope ? JSON.stringify(envelope) : null]);
}

function envelopeFor(row) {
  const channel = process.env.EXAM_SUPPORT_MAIL_MODE ?? 'capture';
  const isNew = row.kind === 'new-ticket';
  const mailbox = isNew ? 'staff' : 'learner';
  const subject = isNew ? `New ticket SUP-${row.reference}` : `Staff reply on ticket SUP-${row.reference}`;
  const text = isNew ? 'Open the Exam Simulator support queue to review the ticket.'
    : 'Open your Exam Simulator support history to read the reply.';
  if (channel === 'capture') return {
    channel, payload: { to: [`${mailbox}@${row.tenant}.example.invalid`], subject, text }
  };

  const recipient = JSON.parse(process.env.EXAM_SUPPORT_MAILBOXES ?? '{}')?.[row.tenant]?.[mailbox];
  if (channel !== 'resend' || !process.env.EXAM_SUPPORT_FROM || !process.env.RESEND_API_KEY
    || typeof recipient !== 'string' || !/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(recipient)) {
    throw new Error('Support email delivery is not configured');
  }
  return { channel, payload: { from: process.env.EXAM_SUPPORT_FROM, to: [recipient], subject, text } };
}

export async function deliverSupportMail(tenant, learner, {
  staff = '', ticketId = null, kind = null, send = fetch, resolveEmail
} = {}) {
  const production = process.env.VERCEL_ENV === 'production';
  const live = production ? productionSupportLive(tenant) : null;
  const canary = production && !live ? productionSupportCanary(tenant) : null;
  if (production && !live && (!canary || (staff ? staff !== canary.staff : learner !== canary.learner))) {
    return { status: 'disabled' };
  }
  const scope = { supportStaff: staff };
  try {
    const attempt = await scoped(tenant, learner, async client => {
      const { rows: [row] } = await client.query(`
        SELECT * FROM simulator_support_mail WHERE delivered_at IS NULL
          AND ($1::uuid IS NULL OR ticket_id = $1) AND ($2::text IS NULL OR kind = $2)
          AND CASE WHEN $3::text IS NULL THEN COALESCE(envelope->>'channel', 'capture') IN ('capture', 'resend')
                   ELSE envelope->>'channel' = $4 AND envelope->>'campaign' = $3 END
          AND (first_attempt_at IS NULL OR first_attempt_at > now() - interval '23 hours')
        ORDER BY last_attempt_at NULLS FIRST, created_at, id LIMIT 1 FOR UPDATE SKIP LOCKED
      `, [ticketId, kind, live?.campaign ?? canary?.ticketKey ?? null, live ? productionLiveChannel : productionCanaryChannel]);
      if (!row) return null;
      const envelope = row.envelope ?? envelopeFor(row);
      await client.query(`
        UPDATE simulator_support_mail SET envelope = $2,
          first_attempt_at = COALESCE(first_attempt_at, clock_timestamp()), last_attempt_at = clock_timestamp()
        WHERE id = $1
      `, [row.id, JSON.stringify(envelope)]);
      return { id: row.id, learner: row.learner, ticketId: row.ticket_id, kind: row.kind };
    }, scope);
    if (!attempt) return { status: 'none' };
    const { id } = attempt;
    const verifiedCanary = canary ? await verifiedSupportCanary(productionSupportCanary(tenant), resolveEmail) : null;
    const replyRecipient = live && attempt.kind === 'staff-reply' ? {
      learner: attempt.learner, ticketId: attempt.ticketId, campaign: live.campaign,
      email: await verifiedSupportRecipient(live, attempt.learner, resolveEmail)
    } : null;
    return await scoped(tenant, learner, async client => {
      const { rows: [row] } = await client.query(`
        SELECT * FROM simulator_support_mail WHERE id = $1 AND delivered_at IS NULL
          AND first_attempt_at > now() - interval '23 hours' FOR UPDATE SKIP LOCKED
      `, [id]);
      if (!row) return { status: 'none' };
      const { channel, payload } = row.envelope;
      // Retry the same payload only while the configured sender and mailbox are still approved.
      const current = live
        ? productionLiveEnvelope(productionSupportLive(tenant), row, row.kind, replyRecipient)
        : production
          ? productionCanaryEnvelope(verifiedCanary, { ...row, id: row.ticket_id, submission_key: row.envelope.campaign }, row.kind)
          : envelopeFor(row);
      if (!current || channel !== current.channel || payload.from !== current.payload.from
        || payload.to.length !== 1 || payload.to[0] !== current.payload.to[0]
        || (production && (row.envelope.campaign !== current.campaign || row.envelope.staff !== current.staff
          || row.envelope.replyKey !== current.replyKey
          || payload.subject !== current.payload.subject || payload.text !== current.payload.text))) return { status: 'pending' };
      const reference = channel === 'capture' ? null : await sendResend(payload, id, send);
      await client.query(`
        UPDATE simulator_support_mail SET delivered_at = clock_timestamp(), provider_reference = $2 WHERE id = $1
      `, [id, reference]);
      return { status: channel === 'capture' ? 'captured' : 'accepted' };
    }, scope);
  } catch {
    // The ticket or reply has already committed. Retry the durable notification separately.
    return { status: 'pending' };
  }
}
