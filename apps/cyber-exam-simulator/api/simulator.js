import { tenants, policyFor, catalogFor } from '../server/catalog.mjs';
import { createFeedback, listFeedback } from '../server/feedback.mjs';
import { scoped } from '../server/database.mjs';
import { newSession, previewEnabled, readSession } from '../server/session.mjs';
import { loadExamReport, renderExamPdf, reportFilename } from '../server/exam-report.mjs';
import { capturedAttachment, deliverReport } from '../server/report-email.mjs';
import { saveReadiness, readiness, progress } from '../server/reporting.mjs';
import { RequestError, changeAttempt, history, loadAttempt, present, startAttempt } from '../server/attempts.mjs';
import { createSupportTicket, loadSupportTicket, supportContext, supportHistory } from '../server/support.mjs';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    if (!previewEnabled()) throw new RequestError(404, 'Preview unavailable.');
    const { tenant, action } = req.query;
    if (typeof tenant !== 'string' || !Object.hasOwn(tenants, tenant)) throw new RequestError(404, 'Organization unavailable.');
    const settings = tenants[tenant];
    const policy = policyFor(settings);
    const learner = readSession(req.headers.cookie, tenant);
    if (req.method === 'GET' && action === 'catalog') return res.json({ ...settings, policy, tracks: catalogFor(policy), signedIn: Boolean(learner) });
    if (req.method === 'POST') {
      const scheme = process.env.VERCEL ? 'https' : 'http';
      if (req.headers.origin !== `${scheme}://${req.headers.host}`) throw new RequestError(403, 'Request origin is unavailable.');
      if (!req.headers['content-type']?.startsWith('application/json')) throw new RequestError(415, 'Send JSON.');
    }
    if (req.method === 'POST' && action === 'session') {
      if (!learner) {
        const session = newSession(tenant, Boolean(process.env.VERCEL));
        await scoped(tenant, session.learner, client =>
          client.query('INSERT INTO simulator_membership (tenant, learner) VALUES ($1, $2)', [tenant, session.learner]));
        res.setHeader('Set-Cookie', session.cookie);
      }
      return res.json({ signedIn: true });
    }
    if (!learner) throw new RequestError(401, 'Enter the preview before continuing.');
    if (req.method === 'POST' && action === 'report-email') {
      return res.json(await deliverReport(tenant, learner, req.body?.id, settings.name));
    }
    if (req.method === 'GET' && (action === 'report-pdf' || action === 'report-email-attachment')) {
      const { id } = req.query;
      const attachment = action === 'report-email-attachment'
        ? await scoped(tenant, learner, client => capturedAttachment(client, id, settings.name))
        : await renderExamPdf(await scoped(tenant, learner, client => loadExamReport(client, id, settings.name)));
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${reportFilename(id)}"`);
      return res.end(attachment);
    }
    const result = await scoped(tenant, learner, async client => {
      if (action === 'feedback') {
        if (req.method === 'GET') return listFeedback(client, req.query.before);
        if (req.method === 'POST') return createFeedback(client, tenant, learner, req.body ?? {});
      }
      if (req.method === 'GET' && action === 'history') return history(client);
      if (req.method === 'GET' && action === 'progress') return progress(client);
      if (req.method === 'GET' && action === 'readiness') return readiness(client, policy);
      if (req.method === 'GET' && action === 'support-tickets') return supportHistory(client);
      if (req.method === 'GET' && action === 'support-ticket') return loadSupportTicket(client, req.query.id);
      if (req.method === 'GET' && action === 'support-context') return supportContext(client);
      if (req.method === 'POST' && action === 'support-tickets') {
        return createSupportTicket(client, tenant, learner, req.body ?? {});
      }
      if (req.method === 'GET' && action === 'attempt') return present(await loadAttempt(client, req.query.id));
      if (req.method === 'POST' && action === 'start') {
        return startAttempt(client, tenant, learner, policy, req.body ?? {});
      }
      if (req.method === 'POST' && action === 'attempt') {
        const result = await changeAttempt(client, req.body ?? {});
        if (policy.readiness && req.body?.operation === 'submit' && result.status === 'submitted') {
          await saveReadiness(client, tenant, learner, result.track, result.id);
        }
        return result;
      }
      throw new RequestError(404, 'Endpoint unavailable.');
    });
    return res.json(result);
  } catch (error) {
    if (error instanceof RequestError) return res.status(error.status).json({ error: error.message });
    console.error('Simulator request failed', { code: error.code ?? 'unexpected' });
    return res.status(500).json({ error: 'The simulator is temporarily unavailable.' });
  }
}
