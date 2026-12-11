import { createHash, createHmac, randomUUID } from 'node:crypto';
import { RequestError } from './attempts.mjs';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const invalidInvite = () => new RequestError(404, 'This invitation is invalid, expired, or already accepted.');
const pageSize = 25;

function invitationToken(tenant, id, nonce) {
  return createHmac('sha256', process.env.EXAM_SESSION_SECRET)
    .update(`learner-invite:${tenant}:${id}:${nonce}`).digest('base64url');
}

export function inviteDigest(token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw invalidInvite();
  return createHash('sha256').update(token).digest('hex');
}

export async function directory(client, { before, search }, { enrolledOnly = false } = {}) {
  if (before != null && (typeof before !== 'string' || !/^[01]:/.test(before) || !uuid.test(before.slice(2)))) {
    throw new RequestError(400, 'Invalid directory page.');
  }
  if (search != null && (typeof search !== 'string' || search.length > 254 || search.includes('\0'))) {
    throw new RequestError(400, 'Enter a shorter search.');
  }
  const { rows } = await client.query(`
    WITH entries AS (
      ${enrolledOnly ? `
      SELECT 1 AS group_order, learner AS id, NULL::text AS name, NULL::text AS email,
        'active' AS status, NULL::timestamptz AS "expiresAt"
      FROM simulator_membership
      ` : `
      SELECT 0 AS group_order, id, name, email,
        CASE WHEN expires_at <= now() THEN 'expired' ELSE 'invited' END AS status, expires_at AS "expiresAt"
      FROM simulator_learner_invitation WHERE learner IS NULL
      UNION ALL
      SELECT 1, m.learner, i.name, i.email, 'active', NULL
      FROM simulator_membership m
      LEFT JOIN simulator_learner_invitation i ON (i.tenant, i.learner) = (m.tenant, m.learner)
      `}
    )
    SELECT * FROM entries
    WHERE ($1::text IS NULL OR strpos(lower(concat_ws(' ', name, email, id::text)), $1) > 0)
      AND ($2::int IS NULL OR (group_order, id) > ($2, $3::uuid))
    ORDER BY group_order, id LIMIT $4
  `, [search?.trim().toLowerCase() || null, before ? Number(before[0]) : null, before?.slice(2) ?? null, pageSize + 1]);
  const last = rows[pageSize - 1];
  return {
    items: rows.slice(0, pageSize).map(({ group_order, ...item }) => item),
    before: rows.length > pageSize ? `${last.group_order}:${last.id}` : null
  };
}

export async function issueInvitation(client, tenant, actor, body) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!name || name.length > 100 || name.includes('\0')) throw new RequestError(400, 'Enter a learner name.');
  if (email.length > 254 || !/^[^\s@<>\x00-\x1f]+@[^\s@<>\x00-\x1f]+\.[^\s@<>\x00-\x1f]+$/.test(email)) {
    throw new RequestError(400, 'Enter a valid learner email address.');
  }

  await client.query("SELECT pg_advisory_xact_lock(hashtextextended('learner-invite:' || $1 || ':' || $2, 0))", [tenant, email]);
  const { rows: [existing] } = await client.query(`
    SELECT id, name, nonce, token_digest, accepted_at, expires_at, expires_at <= clock_timestamp() AS expired
    FROM simulator_learner_invitation WHERE email = $1
  `, [email]);
  if (existing?.accepted_at) throw new RequestError(409, 'This learner already belongs to this tenant.');

  if (existing && !existing.expired) {
    if (name !== existing.name) throw new RequestError(409, 'An invitation already exists for this email and a different name.');
    const token = invitationToken(tenant, existing.id, existing.nonce);
    if (inviteDigest(token) !== existing.token_digest) {
      throw new RequestError(409, 'The invitation cannot be copied after a signing key change. It can be reissued after expiration.');
    }
    return { id: existing.id, email, token, expiresAt: existing.expires_at };
  }

  const id = existing?.id ?? randomUUID();
  const nonce = randomUUID();
  const token = invitationToken(tenant, id, nonce);
  const { rows: [saved] } = existing
    ? await client.query(`
        UPDATE simulator_learner_invitation
        SET name = $2, token_digest = $3, nonce = $4, invited_by = $5,
          invited_at = now(), expires_at = now() + interval '7 days'
        WHERE id = $1 RETURNING expires_at
      `, [id, name, inviteDigest(token), nonce, actor])
    : await client.query(`
        INSERT INTO simulator_learner_invitation (id, tenant, name, email, token_digest, nonce, invited_by, expires_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, now() + interval '7 days') RETURNING expires_at
      `, [id, tenant, name, email, inviteDigest(token), nonce, actor]);
  return { id, email, token, expiresAt: saved.expires_at };
}

export async function acceptInvitation(client, tenant, learner, digest) {
  const { rows: [invite] } = await client.query(`
    SELECT id FROM simulator_learner_invitation
    WHERE token_digest = $1 AND accepted_at IS NULL AND expires_at > clock_timestamp()
    FOR UPDATE
  `, [digest]);
  if (!invite) throw invalidInvite();
  await client.query('INSERT INTO simulator_membership (tenant, learner) VALUES ($1, $2)', [tenant, learner]);
  const { rowCount } = await client.query(`
    UPDATE simulator_learner_invitation SET learner = $2, accepted_at = clock_timestamp()
    WHERE id = $1 AND accepted_at IS NULL AND expires_at > clock_timestamp()
  `, [invite.id, learner]);
  if (!rowCount) throw invalidInvite();
}
