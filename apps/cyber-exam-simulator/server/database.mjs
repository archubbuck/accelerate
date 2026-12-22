import pg from 'pg';

let connectionPool;
export function database() {
  if (!process.env.DATABASE_URL) throw new Error('Database is not configured');
  connectionPool ??= new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    max: 4,
    connectionTimeoutMillis: 5000
  });
  return connectionPool;
}

export async function scoped(tenant, learner, operation, {
  supportStaff = '', dashboardReader = '', directoryAdmin = '', inviteClaim = '', identitySubject = '', rosterAdmin = '', tenantBilling = '', roleAdmin = '', previewRoles = '', questionAdmin = ''
} = {}) {
  const client = await database().connect();
  try {
    await client.query('BEGIN');
    await client.query(`
      SELECT set_config('exam.tenant', $1, true), set_config('exam.learner', $2, true),
        set_config('exam.support_staff', $3, true), set_config('exam.dashboard_reader', $4, true),
        set_config('exam.directory_admin', $5, true), set_config('exam.invite_claim', $6, true),
        set_config('exam.identity_subject', $7, true), set_config('exam.roster_admin', $8, true), set_config('exam.tenant_billing', $9, true),
        set_config('exam.role_admin', $10, true), set_config('exam.preview_roles', $11, true), set_config('exam.question_admin', $12, true)
    `, [tenant, learner, supportStaff, dashboardReader, directoryAdmin, inviteClaim, identitySubject, rosterAdmin, tenantBilling, roleAdmin, previewRoles, questionAdmin]);
    const result = await operation(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
