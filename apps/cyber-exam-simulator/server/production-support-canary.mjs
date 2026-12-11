import { productionIdentityConfig, resolveVerifiedLearnerEmail } from './production-identity.mjs';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const mailbox = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;
export const productionCanaryChannel = 'production-canary';

export function productionSupportCanary(tenant) {
  const identity = productionIdentityConfig();
  if (!identity || process.env.EXAM_SUPPORT_PRODUCTION_CANARY_ENABLED !== '1') return null;
  const from = process.env.EXAM_SUPPORT_FROM;
  if (!from || !process.env.RESEND_API_KEY) return null;
  try {
    const config = JSON.parse(process.env.EXAM_SUPPORT_PRODUCTION_CANARY ?? '{}');
    const roster = JSON.parse(process.env.EXAM_SUPPORT_PRODUCTION_STAFF_MAILBOXES ?? '{}');
    if (config.tenant !== tenant || !Object.hasOwn(roster, tenant) || !mailbox.test(roster[tenant])
      || ![config.learner, config.staff, config.ticketKey, config.replyKey].every(value => uuid.test(value))
      || ![config.staffTo, config.learnerTo].every(value => typeof value === 'string' && mailbox.test(value))) return null;
    return { ...config, identity, from };
  } catch {
    return null;
  }
}

export async function verifiedSupportCanary(config, resolveEmail = resolveVerifiedLearnerEmail) {
  if (!config) return null;
  try {
    const verified = await resolveEmail(config.tenant, config.learner, config.identity);
    return verified?.toLowerCase() === config.learnerTo.toLowerCase() ? config : null;
  } catch {
    return null;
  }
}

export async function prepareSupportCanary(tenant, actor, submissionKey) {
  const config = productionSupportCanary(tenant);
  if (!config) return null;
  const eligible = actor.role === 'learner'
    ? config.learner === actor.id && config.ticketKey === submissionKey
    : config.staff === actor.id && config.replyKey === submissionKey;
  return eligible ? verifiedSupportCanary(config) : null;
}

export function productionCanaryEnvelope(config, ticket, kind) {
  if (!config || ticket.tenant !== config.tenant || ticket.learner !== config.learner
    || ticket.submission_key !== config.ticketKey) return null;
  const isNew = kind === 'new-ticket';
  const destination = isNew ? 'support-queue' : 'support';
  const path = `/t/${ticket.tenant}/${destination}/${ticket.id ?? ticket.ticket_id}`;
  const url = new URL(path, config.identity.origin).href;
  return {
    channel: productionCanaryChannel,
    campaign: config.ticketKey,
    replyKey: config.replyKey,
    staff: config.staff,
    payload: {
      from: config.from,
      to: [isNew ? config.staffTo : config.learnerTo],
      subject: isNew ? `[Canary] New ticket SUP-${ticket.reference}` : `[Canary] Staff reply on ticket SUP-${ticket.reference}`,
      text: `Exam Simulator production notification test. Sign in to view the synthetic ticket: ${url}`
    }
  };
}
