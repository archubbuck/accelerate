import { RequestError } from './attempts.mjs';
import { paidAccessPredicate } from './billing.mjs';
import { trackPolicy, tracks } from './catalog.mjs';
import { accessPolicy, defaultAccess, hasLearnerAccess, readLearnerAccess } from './learner-access.mjs';
import { licensedThrough } from './tenant-licenses.mjs';
import { readProfile } from './user-profile.mjs';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const states = ['active', 'suspended', 'removed'];
const memberships = ['default', 'trial', 'basic'];
const pageSize = 25;

const entryFields = `
  COALESCE(m.learner, p.support_staff_id) AS id,
  p.subject,
  COALESCE(a.name, i.name) AS name, i.email,
  COALESCE(a.state, 'active') AS state,
  a.access_through::text AS "accessThrough",
  COALESCE(a.membership, 'default') AS membership,
  CASE WHEN p.is_admin THEN 'administrator' WHEN p.support_staff_id IS NOT NULL AND NOT p.staff_disabled THEN 'support' ELSE 'learner' END AS role,
  p.revoked_at IS NOT NULL AS revoked,
  m.learner IS NOT NULL AS enrolled,
  i.accepted_at AS "joinedAt", i.id AS "invitationId"`;
const learnerJoins = `
  LEFT JOIN simulator_learner_access a ON (a.tenant, a.learner) = (m.tenant, m.learner)
  LEFT JOIN simulator_learner_invitation i ON (i.tenant, i.learner) = (m.tenant, m.learner)`;
const learnersFrom = production => production
  ? `FROM simulator_production_access p
    LEFT JOIN simulator_membership m ON (m.tenant, m.learner) = (p.tenant, p.learner_id)
    ${learnerJoins}`
  : `FROM simulator_membership m
    LEFT JOIN simulator_production_access p ON (p.tenant, p.learner_id) = (m.tenant, m.learner)
    ${learnerJoins}`;

function entry({ subject, revoked, state, invitationId, ...row }, identity) {
  return {
    ...row,
    name: row.name || [identity?.firstName, identity?.lastName].filter(Boolean).join(' ') || null,
    email: identity?.emailAddresses.find(item => item.id === identity.primaryEmailAddressId)?.emailAddress ?? row.email,
    joinedAt: identity?.createdAt != null ? new Date(identity.createdAt).toISOString() : row.joinedAt,
    lastSignInAt: identity?.lastSignInAt != null ? new Date(identity.lastSignInAt).toISOString() : null,
    status: row.status ?? (revoked ? 'revoked' : identity?.banned || identity?.locked ? 'locked'
      : state === 'active' && !hasLearnerAccess({ state, accessThrough: row.accessThrough }) ? 'access-expired' : state),
    manageable: row.role === 'learner' && row.enrolled && !revoked
  };
}

export async function identityRecords(clerk, rows) {
  const userId = [...new Set(rows.flatMap(row => row.subject ? [row.subject] : []))];
  if (!clerk || !userId.length) return new Map();
  const result = new Map();
  for (let index = 0; index < userId.length; index += 75) {
    const batch = userId.slice(index, index + 75);
    const { data } = await clerk.users.getUserList({ userId: batch, limit: batch.length });
    for (const user of data) result.set(user.id, user);
  }
  return result;
}

export async function directory(client, { before, search = '', status = 'all' }, clerk, { peopleOnly = false } = {}) {
  if (before != null && (typeof before !== 'string' || !/^[01]:/.test(before) || !uuid.test(before.slice(2)))) {
    throw new RequestError(400, 'Invalid directory page.');
  }
  if (typeof search !== 'string' || search.length > 254 || search.includes('\0')) {
    throw new RequestError(400, 'Enter a shorter search.');
  }
  if (!['all', ...states, 'access-expired', 'invited', 'expired', 'cancelled', 'revoked', 'locked'].includes(status)) {
    throw new RequestError(400, 'Choose an available status.');
  }
  const term = search.trim().toLowerCase();
  const matches = [];
  let cursor = before ?? null;
  do {
    const { rows } = await client.query(`
      WITH entries AS (
        SELECT 0 AS group_order, id, NULL::text AS subject, name, email, NULL::text AS state,
          NULL::text AS "accessThrough", NULL::text AS membership, 'learner' AS role, false AS revoked,
          false AS enrolled, NULL::timestamptz AS "joinedAt", NULL::uuid AS "invitationId",
          CASE WHEN revoked_at IS NOT NULL THEN 'cancelled' WHEN expires_at <= now() THEN 'expired' ELSE 'invited' END AS status,
          expires_at AS "expiresAt"
        FROM simulator_learner_invitation WHERE learner IS NULL
        UNION ALL
        SELECT 1, ${entryFields}, NULL::text, NULL::timestamptz ${learnersFrom(Boolean(clerk))}
      )
      SELECT * FROM entries WHERE (NOT $3::boolean OR group_order = 1)
        AND ($1::int IS NULL OR (group_order, id) > ($1, $2::uuid))
      ORDER BY group_order, id LIMIT 75
    `, [cursor ? Number(cursor[0]) : null, cursor?.slice(2) ?? null, peopleOnly]);
    const identities = await identityRecords(clerk, rows);
    for (const { group_order, ...row } of rows) {
      const user = entry(row, identities.get(row.subject));
      if ((status === 'all' || user.status === status) &&
        [user.id, row.subject, user.name, user.email].some(value => value?.toLowerCase().includes(term))) {
        matches.push({ user, cursor: `${group_order}:${user.id}` });
      }
    }
    const last = rows.at(-1);
    cursor = rows.length === 75 ? `${last.group_order}:${last.id}` : null;
  } while (cursor && matches.length <= pageSize);
  return {
    items: matches.slice(0, pageSize).map(({ user }) => user),
    before: matches.length > pageSize ? matches[pageSize - 1].cursor : null
  };
}

async function target(client, id, production) {
  if (typeof id !== 'string' || !uuid.test(id)) throw new RequestError(404, 'User unavailable.');
  const { rows: [row] } = await client.query(`
    SELECT ${entryFields} ${learnersFrom(production)}
    WHERE COALESCE(m.learner, p.support_staff_id) = $1
  `, [id]);
  if (!row) throw new RequestError(404, 'User unavailable.');
  return row;
}

export async function userDetails(client, id, organization, clerk, { includeProfile = false } = {}) {
  const row = await target(client, id, Boolean(clerk));
  const access = row.enrolled ? await readLearnerAccess(client, id) : defaultAccess;
  const identity = (await identityRecords(clerk, [row])).get(row.subject);
  const user = entry(row, identity);
  const { rows: [billing] } = row.enrolled ? await client.query(`
    SELECT paid_through AS "paidThrough", ${paidAccessPredicate} AS entitled FROM simulator_billing
    WHERE learner = $1 AND live_mode = $2
  `, [id, Boolean(clerk)]) : { rows: [] };
  const sponsorship = row.enrolled && (!clerk || process.env.EXAM_PRODUCTION_SUBSCRIBER_BANKS_ENABLED === '1')
    ? await licensedThrough(client, Boolean(clerk), id) : null;
  const entitled = billing?.entitled || sponsorship;
  const policy = accessPolicy(organization, access);
  const certifications = row.enrolled ? Object.entries(tracks).map(([track, { name }]) => {
    const base = trackPolicy(policy, track);
    const paid = trackPolicy(policy, track, 'subscription', Boolean(clerk));
    const allowed = user.status === 'active';
    return {
      id: track, name, exam: allowed && (base.exam || Boolean(entitled && paid?.exam)),
      study: allowed && (base.study || Boolean(entitled && paid?.study))
    };
  }) : [];
  return { user, access, certifications, paidThrough: billing?.paidThrough ?? null, tenantPaidThrough: sponsorship,
    audit: await userAudit(client, id, row.invitationId),
    ...(includeProfile && {
      grants: row.enrolled ? policy.grants : [],
      profile: identity ? readProfile(identity) : null
    }) };
}

export async function userAudit(client, id, invitation = null) {
  if (typeof id !== 'string' || !uuid.test(id)) throw new RequestError(404, 'User unavailable.');
  const { rows } = await client.query(`
    SELECT target, actor, operation, changes, created_at AS "createdAt"
    FROM simulator_user_audit WHERE target IN ($1, $2) ORDER BY id DESC LIMIT 50
  `, [id, invitation]);
  return rows;
}

export async function recordUserAction(client, tenant, target, actor, operation, changes = {}) {
  await client.query(`
    INSERT INTO simulator_user_audit (tenant, target, actor, operation, changes)
    VALUES ($1, $2, $3, $4, $5)
  `, [tenant, target, actor, operation, JSON.stringify(changes)]);
}

function validateAccess(body, organization) {
  const { name, state, membership, accessThrough, restrictions, revision } = body;
  if (typeof name !== 'string' || name.trim().length > 100 || name.includes('\0')) {
    throw new RequestError(400, 'Enter a display name of up to 100 characters.');
  }
  if (!states.includes(state) || !memberships.includes(membership) ||
    (membership === 'basic' && !organization.grants.includes('Basic'))) {
    throw new RequestError(400, 'Choose a status and membership available in this tenant.');
  }
  if (accessThrough !== null && (typeof accessThrough !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(accessThrough) || accessThrough < '1900-01-01' ||
    !Number.isFinite(Date.parse(accessThrough)) || new Date(accessThrough).toISOString().slice(0, 10) !== accessThrough)) {
    throw new RequestError(400, 'Enter a valid access date.');
  }
  if (!restrictions || typeof restrictions !== 'object' || Array.isArray(restrictions) ||
    !Number.isSafeInteger(revision) || revision < 0) throw new RequestError(400, 'Invalid access settings.');
  const blocked = {};
  for (const [track, modes] of Object.entries(restrictions)) {
    if (!Object.hasOwn(tracks, track) || !Array.isArray(modes) || modes.some(mode => !['exam', 'study'].includes(mode))) {
      throw new RequestError(400, 'Choose available certification modes.');
    }
    if (modes.length) blocked[track] = ['exam', 'study'].filter(mode => modes.includes(mode));
  }
  return { name: name.trim() || null, state, membership, accessThrough, restrictions: blocked };
}

export async function updateUser(client, tenant, organization, actor, body, production) {
  const { id } = body;
  const next = validateAccess(body, organization);
  const row = await target(client, id, production);
  if (!row.enrolled || row.role !== 'learner' || row.revoked || row.id === actor) {
    throw new RequestError(403, 'This account cannot be changed from learner management.');
  }
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1 || ':' || $2, 0))", [tenant, id]);
  const before = await readLearnerAccess(client, id);
  if (before.revision !== body.revision) throw new RequestError(409, 'This user was updated. Reopen the profile before saving.');
  if (next.state === 'removed' && before.state !== 'removed' && body.confirmRemoval !== true) {
    throw new RequestError(400, 'Confirm removal of this learner’s tenant access.');
  }
  const changes = Object.fromEntries(Object.entries(next).flatMap(([key, value]) => {
    const previous = before[key];
    if (key === 'restrictions') {
      const changed = Object.keys(tracks).some(track => String(value[track] ?? []) !== String(previous[track] ?? []));
      return changed ? [[key, { before: previous, after: value }]] : [];
    }
    return value !== previous ? [[key, { before: previous, after: value }]] : [];
  }));
  if (!Object.keys(changes).length) return;
  await client.query(`
    INSERT INTO simulator_learner_access (tenant, learner, name, state, membership, access_through, restrictions, revision)
    VALUES ($1, $2, $3, $4, $5, $6, $7, 1)
    ON CONFLICT (tenant, learner) DO UPDATE SET name = excluded.name, state = excluded.state,
      membership = excluded.membership, access_through = excluded.access_through, restrictions = excluded.restrictions,
      revision = simulator_learner_access.revision + 1
  `, [tenant, id, next.name, next.state, next.membership, next.accessThrough, JSON.stringify(next.restrictions)]);
  await recordUserAction(client, tenant, id, actor, 'access-updated', changes);
}
