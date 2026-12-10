import { database } from '../server/database.mjs';

export default async function handler(_req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const { rows } = await database().query(`
      SELECT count(*) = 12 AND bool_and(
        relation.relforcerowsecurity
        AND row_security_active(relation.oid)
        AND NOT pg_has_role(relation.relowner, 'USAGE')
      ) AND (
        SELECT count(*) = 6
        FROM pg_policy
        WHERE (polrelid, polname) IN (
          (to_regclass('public.simulator_membership'), 'simulator_membership_dashboard'),
          (to_regclass('public.simulator_attempt'), 'simulator_attempt_dashboard'),
          (to_regclass('public.simulator_support_ticket'), 'simulator_support_ticket_dashboard'),
          (to_regclass('public.simulator_membership'), 'simulator_membership_roster_read'),
          (to_regclass('public.simulator_learner_invitation'), 'simulator_invitation_roster_read'),
          (to_regclass('public.simulator_billing'), 'simulator_billing_roster_read')
        )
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
        to_regclass('public.simulator_billing'),
        to_regclass('public.simulator_support_mail'),
        to_regclass('public.simulator_feedback_review'),
        to_regclass('public.simulator_support_assignment'),
        to_regclass('public.simulator_learner_invitation')
      )
    `);
    if (!rows[0].ready) return res.status(503).json({ status: 'unavailable' });
    return res.json({ status: 'ok' });
  } catch {
    return res.status(503).json({ status: 'unavailable' });
  }
}
