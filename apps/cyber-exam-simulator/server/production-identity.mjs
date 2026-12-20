import { createClerkClient, verifyToken } from '@clerk/backend';
import { tenants } from './catalog.mjs';
import { scoped } from './database.mjs';
import { hasLearnerAccess } from './learner-access.mjs';

export function productionIdentityConfig(env = process.env) {
  if (env.VERCEL_ENV !== 'production' || env.EXAM_PRODUCTION_AUTH_ENABLED !== '1') return null;
  const { CLERK_PUBLISHABLE_KEY: publishableKey, CLERK_SECRET_KEY: secretKey } = env;
  if (!publishableKey?.startsWith('pk_live_') || !secretKey?.startsWith('sk_live_')) return null;
  try {
    const frontend = Buffer.from(publishableKey.slice('pk_live_'.length), 'base64').toString();
    if (!/^[a-z0-9.-]+\$$/i.test(frontend)) return null;
    const issuer = 'https://' + frontend.slice(0, -1);
    const allowedOrigin = new URL(env.EXAM_PRODUCTION_AUTH_ORIGIN ?? '');
    if (allowedOrigin.protocol !== 'https:' || allowedOrigin.origin !== env.EXAM_PRODUCTION_AUTH_ORIGIN) return null;
    return { publishableKey, secretKey, issuer, origin: allowedOrigin.origin };
  } catch {
    return null;
  }
}

function sessionToken(headers) {
  if (typeof headers.authorization === 'string') {
    return /^Bearer ([^\s]+)$/i.exec(headers.authorization)?.[1];
  }
  return headers.cookie?.split(';').map(value => value.trim()).find(value => value.startsWith('__session='))?.slice(10);
}

async function verifiedProductionSession(headers, config, verify = verifyToken) {
  const token = sessionToken(headers);
  if (!token || token.length > 8192) return null;
  try {
    const claims = await verify(token, { secretKey: config.secretKey, authorizedParties: [config.origin] });
    if (claims.iss !== config.issuer || claims.azp !== config.origin || typeof claims.sid !== 'string'
      || typeof claims.sub !== 'string' || !claims.sub.startsWith('user_')
      || (claims.sts != null && claims.sts !== 'active') || claims.act != null) return null;
    return { subject: claims.sub, sessionId: claims.sid };
  } catch {
    return null;
  }
}

export async function verifiedProductionSubject(headers, config, verify) {
  return (await verifiedProductionSession(headers, config, verify))?.subject ?? null;
}

export async function productionMembership(tenant, subject) {
  const { rows: [membership] } = await scoped(tenant, '', client => client.query(`
    SELECT identity.learner_id, CASE WHEN NOT identity.staff_disabled THEN identity.support_staff_id END AS support_staff_id, identity.is_admin,
      COALESCE(access.state, 'active') AS state, access.access_through::text AS "accessThrough"
    FROM simulator_production_access identity
    LEFT JOIN simulator_learner_access access
      ON (access.tenant, access.learner) = (identity.tenant, identity.learner_id)
    WHERE identity.subject = $1
  `, [subject]), { identitySubject: subject });
  return {
    learner: hasLearnerAccess(membership) ? membership.learner_id : null,
    staff: membership?.support_staff_id ?? null,
    admin: membership?.is_admin === true
  };
}

export async function productionOrganizations(subject, membershipFor = productionMembership) {
  const organizations = await Promise.all(Object.entries(tenants).map(async ([slug, tenant]) => {
    const membership = await membershipFor(slug, subject);
    if (membership.learner) return { slug, name: tenant.name, workspace: 'learner' };
    if (membership.staff) return { slug, name: tenant.name, workspace: membership.admin ? 'admin' : 'support' };
    return null;
  }));
  return organizations.filter(Boolean);
}

export async function productionPrincipal(headers, tenant, config, verify) {
  const identity = await verifiedProductionSession(headers, config, verify);
  return identity ? { ...identity, ...await productionMembership(tenant, identity.subject) } : null;
}

export function verifiedPrimaryEmail(user) {
  const address = user.emailAddresses.find(item => item.id === user.primaryEmailAddressId);
  return !user.banned && !user.locked && address?.verification?.status === 'verified' && address.emailAddress
    ? address.emailAddress : null;
}

export async function resolveVerifiedLearnerEmail(tenant, learner, config, clerk = createClerkClient({
  secretKey: config.secretKey
})) {
  const { rows: [membership] } = await scoped(tenant, learner, client => client.query(`
    SELECT subject FROM simulator_production_access WHERE learner_id = $1
  `, [learner]));
  if (!membership) return null;
  try {
    const user = await clerk.users.getUser(membership.subject);
    return user.id === membership.subject ? verifiedPrimaryEmail(user) : null;
  } catch (error) {
    if (error.status === 404) return null;
    throw error;
  }
}
