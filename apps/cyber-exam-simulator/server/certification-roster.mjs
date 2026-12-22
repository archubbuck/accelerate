import { RequestError } from './attempts.mjs';
import { paidAccessPredicate } from './billing.mjs';
import { trackPolicy } from './catalog.mjs';
import { tenantPrice } from './tenant-licenses.mjs';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}[0-9a-f]{12}$/i;
const pageSize = 25;

export async function certificationRoster(client, tenant, policy, query, { production = false } = {}) {
  const { track, search, before, access = 'all', format = 'json' } = query;
  const rules = typeof track === 'string' ? trackPolicy(policy, track) : null;
  if (!rules) throw new RequestError(404, 'Certification unavailable.');
  if (!['all', 'allowed', 'unavailable'].includes(access) || !['json', 'csv'].includes(format)) {
    throw new RequestError(400, 'Invalid roster filter or format.');
  }
  if (search != null && (typeof search !== 'string' || search.length > 254 || search.includes('\0'))) {
    throw new RequestError(400, 'Enter a shorter search.');
  }
  if (before != null && (typeof before !== 'string' || !uuid.test(before.replace(/^1:/, '')) || format === 'csv')) {
    throw new RequestError(400, 'Invalid roster page.');
  }
  const paid = trackPolicy(policy, track, 'subscription', production);
  const name = production ? 'NULL::text' : 'i.name';
  const email = production ? 'NULL::text' : 'i.email';
  const invitationJoin = production ? ''
    : 'LEFT JOIN simulator_learner_invitation i ON (i.tenant, i.learner) = (m.tenant, m.learner)';
  const productionJoin = production
    ? 'JOIN simulator_production_access p ON (p.tenant, p.learner_id) = (m.tenant, m.learner) AND p.revoked_at IS NULL'
    : '';
  const sponsor = Boolean(tenantPrice()) && (!production || process.env.EXAM_PRODUCTION_SUBSCRIBER_BANKS_ENABLED === '1');
  const seatJoin = sponsor ? `
    LEFT JOIN simulator_tenant_seat s ON (s.tenant, s.learner) = (m.tenant, m.learner) AND s.live_mode = $8
    LEFT JOIN simulator_tenant_subscription tb ON (tb.tenant, tb.live_mode) = (s.tenant, s.live_mode) AND s.slot <= tb.quantity
  ` : '';
  const paidThrough = sponsor ? 'greatest(b.paid_through, tb.paid_through)' : 'b.paid_through';
  const { rows: [result] } = await client.query(`
    WITH enrollment AS MATERIALIZED (
      SELECT m.learner AS id, ${name} AS name, ${email} AS email, ${paidThrough} AS "paidThrough",
        COALESCE(${sponsor ? paidThrough + ' > clock_timestamp()' : 'b.' + paidAccessPredicate}, false) AS entitled,
        (COALESCE(a.state, 'active') = 'active'
          AND (a.access_through IS NULL OR a.access_through >= (now() AT TIME ZONE 'UTC')::date)) AS enabled,
        COALESCE(a.restrictions -> $12 ? 'exam', false) AS "examBlocked",
        COALESCE(a.restrictions -> $12 ? 'study', false) AS "studyBlocked",
        ($4::boolean AND ($12 <> 'comptia-network' OR a.membership IS DISTINCT FROM 'trial')) AS "studyIncluded"
      FROM simulator_membership m
      ${productionJoin}
      ${invitationJoin}
      LEFT JOIN simulator_learner_access a ON (a.tenant, a.learner) = (m.tenant, m.learner)
      LEFT JOIN simulator_billing b ON $7::boolean AND (b.tenant, b.learner) = (m.tenant, m.learner)
        AND b.live_mode = $8
      ${seatJoin}
      WHERE m.tenant = $1
        AND ($2::text IS NULL OR strpos(lower(concat_ws(' ', ${name}, ${email}, m.learner::text)), $2) > 0)
    ), roster AS (
      SELECT *, (enabled AND ((NOT "examBlocked" AND ($3::boolean OR (entitled AND $5::boolean)))
        OR (NOT "studyBlocked" AND ("studyIncluded" OR (entitled AND $6::boolean))))) AS "hasAccess"
      FROM enrollment
    ), selected AS (
      SELECT * FROM roster
      WHERE ($9 = 'all' OR "hasAccess" = ($9 = 'allowed'))
        AND ($10::uuid IS NULL OR id > $10)
      ORDER BY id LIMIT $11
    )
    SELECT (SELECT count(*)::int FROM roster) AS total,
      (SELECT count(*)::int FROM roster WHERE "hasAccess") AS allowed,
      COALESCE((SELECT jsonb_agg(selected ORDER BY id) FROM selected), '[]'::jsonb) AS items
  `, [tenant, search?.trim().toLowerCase() || null, rules.exam, rules.study,
    Boolean(paid?.exam), Boolean(paid?.study), Boolean(paid), process.env.VERCEL_ENV === 'production',
    access, before?.replace(/^1:/, '') ?? null, format === 'csv' ? null : pageSize + 1, track]);
  const items = result.items.map(({ id, name, email, paidThrough, entitled, enabled, examBlocked, studyBlocked, studyIncluded }) => ({
    id, name, email, exam: enabled && !examBlocked && rules.exam, study: enabled && !studyBlocked && studyIncluded,
    ...(paid && { subscription: { exam: enabled && !examBlocked && paid.exam && entitled, study: enabled && !studyBlocked && paid.study && entitled } }),
    examAccess: enabled && !examBlocked ? modeAccess(rules.exam, paid?.exam, entitled, paidThrough) : 'Blocked',
    studyAccess: enabled && !studyBlocked ? modeAccess(studyIncluded, paid?.study, entitled, paidThrough) : 'Blocked',
    subscriptionExpiresAt: paidThrough
  }));
  if (format === 'csv') return { csv: rosterCsv(items) };
  return {
    counts: { all: result.total, allowed: result.allowed, unavailable: result.total - result.allowed },
    before: items.length > pageSize ? items[pageSize - 1].id : null,
    items: items.slice(0, pageSize)
  };
}

function modeAccess(included, subscriberMode, entitled, paidThrough) {
  if (included) return 'Included';
  if (!subscriberMode) return 'Unavailable for this certification';
  if (entitled) return 'Subscription active';
  return paidThrough ? 'Subscription expired' : 'Subscription required';
}

function rosterCsv(items) {
  const cell = value => {
    const text = String(value ?? '');
    const safe = /^[\s\uFEFF]*[=+\-@\t\r\n]/.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const rows = [['Learner ID', 'Name', 'Email', 'Timed exam access', 'Study access', 'Subscription expiration']];
  for (const item of items) {
    rows.push([item.id, item.name, item.email, item.examAccess, item.studyAccess, item.subscriptionExpiresAt]);
  }
  return rows.map(row => row.map(cell).join(',')).join('\r\n') + '\r\n';
}
