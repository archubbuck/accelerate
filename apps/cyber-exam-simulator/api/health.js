import { database } from '../server/database.mjs';

export default async function handler(_req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (process.env.VERCEL_ENV === 'preview' && _req.query?.check === 'preview-neon-target') {
      const host = new URL(process.env.DATABASE_URL).hostname;
      const { rows: [target] } = await database().query(`
        SELECT current_database() AS database,
          current_setting('neon.project_id', true) AS project,
          current_setting('neon.branch_id', true) AS branch
      `);
      console.info('exam-preview-neon-target', { host, ...target });
    }
    const { rows } = await database().query(`
      SELECT count(*) = 8 AND bool_and(
        relation.relforcerowsecurity
        AND row_security_active(relation.oid)
        AND NOT pg_has_role(relation.relowner, 'USAGE')
      ) AS ready
      FROM pg_class AS relation
      WHERE relation.oid IN (
        to_regclass('public.simulator_membership'),
        to_regclass('public.simulator_attempt'),
        to_regclass('public.simulator_readiness_report'),
        to_regclass('public.simulator_report_email'),
        to_regclass('public.simulator_feedback'),
        to_regclass('public.simulator_support_ticket'),
        to_regclass('public.simulator_support_event'),
        to_regclass('public.simulator_billing')
      )
    `);
    if (!rows[0].ready) return res.status(503).json({ status: 'unavailable' });
    return res.json({ status: 'ok' });
  } catch {
    return res.status(503).json({ status: 'unavailable' });
  }
}
