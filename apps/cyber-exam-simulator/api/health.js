import { database } from '../server/database.mjs';

export default async function handler(_req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const { rows } = await database().query("SELECT to_regclass('public.simulator_readiness_report') IS NOT NULL AND to_regclass('public.simulator_report_email') IS NOT NULL AS ready");
    if (!rows[0].ready) return res.status(503).json({ status: 'unavailable' });
    return res.json({ status: 'ok' });
  } catch {
    return res.status(503).json({ status: 'unavailable' });
  }
}
