import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import { neon } from '@neondatabase/serverless';

export function credentialStore(databaseUrl, key) {
  const sql = neon(databaseUrl);
  const columns = (row) => row && ({ ...row, connectionId: row.connection_id, writeEnabled: row.write_enabled });

  return {
    async get(owner) {
      const [row] = await sql`
        SELECT connection_id, organization, project, secret, write_enabled FROM workbranch_azure_connections WHERE owner_id = ${owner}
      `;
      return columns(row);
    },
    async save(owner, { organization, project, pat, writeEnabled = false }) {
      const connectionId = randomUUID();
      const secret = sealPat(key, [owner, connectionId, organization, project], pat);
      await sql`
        INSERT INTO workbranch_azure_connections (owner_id, connection_id, organization, project, secret, write_enabled)
        VALUES (${owner}, ${connectionId}, ${organization}, ${project}, ${secret}, ${writeEnabled})
        ON CONFLICT (owner_id) DO UPDATE SET connection_id = EXCLUDED.connection_id,
          organization = EXCLUDED.organization, project = EXCLUDED.project, secret = EXCLUDED.secret,
          write_enabled = EXCLUDED.write_enabled
      `;
      return { connectionId, organization, project, writeEnabled };
    },
    async remove(owner) {
      await sql`DELETE FROM workbranch_azure_connections WHERE owner_id = ${owner}`;
    },
    decrypt(owner, { connectionId, organization, project, secret }) {
      return openPat(key, [owner, connectionId, organization, project], secret);
    },
  };
}

export function sealPat(key, context, pat) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(JSON.stringify(context)));
  const encrypted = Buffer.concat([cipher.update(pat, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map(part => part.toString('base64url')).join('.');
}

export function openPat(key, context, secret) {
  const [iv, tag, encrypted] = secret.split('.').map(part => Buffer.from(part, 'base64url'));
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.from(JSON.stringify(context)));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}
