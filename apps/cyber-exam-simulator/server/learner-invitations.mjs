import { createHash, createHmac, randomUUID } from 'node:crypto';
import { RequestError } from './attempts.mjs';
import { recordUserAction } from './user-management.mjs';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const invalidInvite = () => new RequestError(404, 'This invitation is invalid, expired, or already accepted.');

function invitationToken(tenant, id, nonce) {
  if ((process.env.EXAM_SESSION_SECRET?.length ?? 0) < 32) {
    throw new RequestError(503, 'Invitation signing is unavailable.');
  }
  return createHmac('sha256', process.env.EXAM_SESSION_SECRET)
    .update(`learner-invite:${tenant}:${id}:${nonce}`).digest('base64url');
}

export function inviteDigest(token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw invalidInvite();
  return createHash('sha256').update(token).digest('hex');
}

export async function issueInvitation(client, tenant, actor, body, clerk) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!name || name.length > 100 || name.includes('\0')) throw new RequestError(400, 'Enter a learner name.');
  if (email.length > 254 || !/^[^\s@<>\x00-\x1f]+@[^\s@<>\x00-\x1f]+\.[^\s@<>\x00-\x1f]+$/.test(email)) {
    throw new RequestError(400, 'Enter a valid learner email address.');
  }

  await client.query("SELECT pg_advisory_xact_lock(hashtextextended('learner-invite:' || $1 || ':' || $2, 0))", [tenant, email]);
  const { rows: [existing] } = await client.query(`
    SELECT id, name, nonce, token_digest, accepted_at, expires_at, revoked_at, expires_at <= clock_timestamp() AS expired
    FROM simulator_learner_invitation WHERE email = $1
  `, [email]);
  if (existing?.accepted_at) throw new RequestError(409, 'This learner already belongs to this tenant.');
  if (clerk) {
    const { data } = await clerk.users.getUserList({ emailAddress: [email], limit: 100 });
    const subjects = data.map(user => user.id);
    if (subjects.length && (await client.query(
      'SELECT 1 FROM simulator_production_access WHERE subject = ANY($1::text[]) LIMIT 1', [subjects]
    )).rowCount) {
      throw new RequestError(409, 'This account already has a tenant record. Open its profile to review access.');
    }
  }

  if (existing && !existing.expired && !existing.revoked_at) {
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
          invited_at = now(), expires_at = now() + interval '7 days', revoked_at = NULL
        WHERE id = $1 RETURNING expires_at
      `, [id, name, inviteDigest(token), nonce, actor])
    : await client.query(`
        INSERT INTO simulator_learner_invitation (id, tenant, name, email, token_digest, nonce, invited_by, expires_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, now() + interval '7 days') RETURNING expires_at
      `, [id, tenant, name, email, inviteDigest(token), nonce, actor]);
  await recordUserAction(client, tenant, id, actor, existing ? 'invitation-reissued' : 'invitation-created');
  return { id, email, token, expiresAt: saved.expires_at };
}

export async function cancelInvitation(client, tenant, actor, id) {
  if (typeof id !== 'string' || !uuid.test(id)) throw invalidInvite();
  const { rowCount } = await client.query(`
    UPDATE simulator_learner_invitation SET revoked_at = clock_timestamp()
    WHERE id = $1 AND learner IS NULL AND revoked_at IS NULL AND expires_at > clock_timestamp()
  `, [id]);
  if (!rowCount) throw invalidInvite();
  await recordUserAction(client, tenant, id, actor, 'invitation-cancelled');
}

export async function acceptInvitation(client, tenant, learner, digest, identity) {
  const { rows: [invite] } = await client.query(`
    SELECT id, email FROM simulator_learner_invitation
    WHERE token_digest = $1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > clock_timestamp()
    FOR UPDATE
  `, [digest]);
  if (!invite) throw invalidInvite();
  if (identity && identity.email.toLowerCase() !== invite.email) {
    throw new RequestError(403, 'Sign in with the verified email that received this invitation.');
  }
  await client.query('INSERT INTO simulator_membership (tenant, learner) VALUES ($1, $2)', [tenant, learner]);
  const { rowCount } = await client.query(`
    UPDATE simulator_learner_invitation SET learner = $2, accepted_at = clock_timestamp()
    WHERE id = $1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > clock_timestamp()
  `, [invite.id, learner]);
  if (!rowCount) throw invalidInvite();
  if (identity) {
    const access = await client.query(`
      INSERT INTO simulator_production_access (tenant, subject, learner_id) VALUES ($1, $2, $3)
      ON CONFLICT (tenant, subject) DO NOTHING
    `, [tenant, identity.subject, learner]);
    if (!access.rowCount) throw new RequestError(409, 'This account already has a tenant record. Ask your administrator to review access.');
  }
  await recordUserAction(client, tenant, invite.id, learner, 'invitation-accepted');
}
