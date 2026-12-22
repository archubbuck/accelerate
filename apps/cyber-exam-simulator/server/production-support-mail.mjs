import { productionIdentityConfig, resolveVerifiedLearnerEmail } from './production-identity.mjs';

const mailbox = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;
export const productionLiveChannel = 'production-live';

export function productionSupportLive(tenant) {
  const identity = productionIdentityConfig();
  const from = process.env.EXAM_SUPPORT_FROM;
  if (!identity || !from || !process.env.RESEND_API_KEY) return null;
  try {
    const enabled = JSON.parse(process.env.EXAM_SUPPORT_PRODUCTION_LIVE_TENANTS ?? '{}');
    const roster = JSON.parse(process.env.EXAM_SUPPORT_PRODUCTION_STAFF_MAILBOXES ?? '{}');
    if (!Object.hasOwn(enabled, tenant) || !Object.hasOwn(roster, tenant)) return null;
    const campaign = enabled[tenant];
    const staffTo = roster[tenant];
    if (typeof campaign !== 'string' || !/^[a-z0-9-]{1,64}$/.test(campaign)
      || typeof staffTo !== 'string' || !mailbox.test(staffTo)) return null;
    return { tenant, campaign, staffTo, from, identity };
  } catch {
    return null;
  }
}

export async function verifiedSupportRecipient(config, learner, resolveEmail = resolveVerifiedLearnerEmail) {
  try {
    const email = await resolveEmail(config.tenant, learner, config.identity);
    return typeof email === 'string' && mailbox.test(email) ? email : null;
  } catch {
    return null;
  }
}

export function productionLiveEnvelope(config, ticket, kind, replyRecipient) {
  if (!config || config.tenant !== ticket.tenant) return null;
  const isNew = kind === 'new-ticket';
  const id = ticket.ticket_id ?? ticket.id;
  if (!isNew && (!replyRecipient?.email || replyRecipient.ticketId !== id
    || replyRecipient.learner !== ticket.learner || replyRecipient.campaign !== config.campaign)) return null;
  const destination = isNew ? 'support-queue' : 'support';
  const url = new URL(`/t/${ticket.tenant}/${destination}/${id}`, config.identity.origin).href;
  return {
    channel: productionLiveChannel,
    campaign: config.campaign,
    payload: {
      from: config.from,
      to: [isNew ? config.staffTo : replyRecipient.email],
      subject: isNew ? `New ticket SUP-${ticket.reference}` : `Staff reply on ticket SUP-${ticket.reference}`,
      text: `Sign in to Exam Simulator to view the support ticket: ${url}`
    }
  };
}
