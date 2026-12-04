import { readFile } from 'node:fs/promises';
import { issueApiKey } from '@accelerate/identity/api-keys';
import { Pool } from 'pg';
import { ownerRole, permissions } from '../server/admin-policy.ts';

const [action, id, name] = process.argv.slice(2);
const database = process.env.WORKBRANCH_DATABASE_URL;
if (!database) throw new Error('WORKBRANCH_DATABASE_URL is required');
if (!['migrate', 'owner', 'user', 'revoke'].includes(action)
    || (action !== 'migrate' && !/^[a-z][a-z0-9-]{0,63}$/.test(id ?? ''))
    || (['owner', 'user'].includes(action) && (!name?.trim() || name.length > 100))) {
  throw new Error('Usage: npm run admin:account -- migrate | owner <id> <name> | user <id> <name> | revoke <id>');
}
const pool = new Pool({ connectionString: database });
try {
  if (action === 'migrate') {
    await pool.query(await readFile(new URL('../sql/workbranch-admin.sql', import.meta.url), 'utf8'));
  } else {
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      // Serialize key issuance and revocation for the same account.
      await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [id]);
      if (action === 'revoke') {
        await db.query('UPDATE workbranch_admin_keys SET revoked_at=now() WHERE subject_id=$1 AND revoked_at IS NULL', [id]);
        await db.query('COMMIT');
      } else {
        const now = new Date();
        const { token, record } = issueApiKey(id, now, new Date(now.getTime() + 8 * 60 * 60 * 1000));
        await db.query(`
          INSERT INTO workbranch_admin_users(id,name) VALUES($1,$2)
          ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,active=true
        `, [id, name.trim()]);
        if (action === 'owner') {
          await db.query('INSERT INTO authorization_roles(id,role_key,name) VALUES($1,$1,$2) ON CONFLICT DO NOTHING', [ownerRole, 'Workspace owner']);
          await db.query('INSERT INTO authorization_role_permissions SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING', [ownerRole, permissions.keys]);
          await db.query('INSERT INTO authorization_user_roles(user_id,role_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [id, ownerRole]);
        }
        await db.query('UPDATE workbranch_admin_keys SET revoked_at=now() WHERE subject_id=$1 AND revoked_at IS NULL', [id]);
        await db.query(`
          INSERT INTO workbranch_admin_keys(id,prefix,hash,subject_id,created_at,expires_at) VALUES($1,$2,$3,$4,$5,$6)
        `, [record.id, record.prefix, record.hash, id, record.createdAt, record.expiresAt]);
        await db.query('COMMIT');
        // Deliver directly to the operator once. The database stores only the hash.
        process.stdout.write(token + '\n');
      }
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    } finally {
      db.release();
    }
  }
} finally {
  await pool.end();
}
