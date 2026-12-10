import { tenants, policyFor, catalogFor } from '../server/catalog.mjs';
import { createFeedback, listFeedback } from '../server/feedback.mjs';
import { scoped } from '../server/database.mjs';
import { clearStaffSession, newSession, newStaffSession, previewEnabled, readSession, readStaffSession } from '../server/session.mjs';
import { loadExamReport, renderExamPdf, reportFilename } from '../server/exam-report.mjs';
import { capturedAttachment, deliverReport } from '../server/report-email.mjs';
import { saveReadiness, readiness, progress } from '../server/reporting.mjs';
import { RequestError, changeAttempt, history, loadAttempt, present, startAttempt } from '../server/attempts.mjs';
import { deliverSupportMail } from '../server/support-mail.mjs';
import { productionIdentityConfig, productionPrincipal, resolveVerifiedLearnerEmail } from '../server/production-identity.mjs';
import {
  createSupportTicket, loadSupportTicket, supportContext, supportHistory, supportQueue, updateSupportTicket
} from '../server/support.mjs';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    const production = productionIdentityConfig();
    if (!production && !previewEnabled()) throw new RequestError(404, 'Simulator unavailable.');
    const { tenant, action } = req.query;
    if (typeof tenant !== 'string' || !Object.hasOwn(tenants, tenant)) throw new RequestError(404, 'Organization unavailable.');
    const settings = tenants[tenant];
    const policy = policyFor(settings);
    if (production && req.headers.host !== new URL(production.origin).host) {
      throw new RequestError(403, 'Request origin is unavailable.');
    }
    if (req.method === 'POST') {
      const scheme = process.env.VERCEL ? 'https' : 'http';
      if (req.headers.origin !== (production?.origin ?? `${scheme}://${req.headers.host}`)) {
        throw new RequestError(403, 'Request origin is unavailable.');
      }
      if (!req.headers['content-type']?.startsWith('application/json')) throw new RequestError(415, 'Send JSON.');
    }
    const principal = production ? await productionPrincipal(req.headers, tenant, production) : null;
    const learner = production ? principal?.learner : readSession(req.headers.cookie, tenant);
    if (req.method === 'GET' && action === 'catalog') {
      return res.json({
        ...settings, policy, tracks: catalogFor(policy), signedIn: Boolean(learner),
        ...(production && { publishableKey: production.publishableKey, identitySignedIn: Boolean(principal) })
      });
    }
    if (req.method === 'POST' && action === 'session') {
      if (production) throw new RequestError(404, 'Endpoint unavailable.');
      if (!learner) {
        const session = newSession(tenant, Boolean(process.env.VERCEL));
        await scoped(tenant, session.learner, client =>
          client.query('INSERT INTO simulator_membership (tenant, learner) VALUES ($1, $2)', [tenant, session.learner]));
        res.setHeader('Set-Cookie', session.cookie);
      }
      return res.json({ signedIn: true });
    }
    if (action === 'support-staff-session') {
      if (production) {
        if (req.method !== 'GET') throw new RequestError(404, 'Endpoint unavailable.');
        return res.json({ signedIn: Boolean(principal?.staff), identitySignedIn: Boolean(principal) });
      }
      const secure = Boolean(process.env.VERCEL);
      if (req.method === 'GET') return res.json({ signedIn: Boolean(readStaffSession(req.headers.cookie, tenant)) });
      if (req.method === 'POST') {
        const signOut = req.body?.signOut === true;
        const cookie = signOut
          ? clearStaffSession(tenant, secure)
          : newStaffSession(tenant, req.body?.token, secure);
        if (!cookie) throw new RequestError(401, 'The staff access token is unavailable for this tenant.');
        res.setHeader('Set-Cookie', cookie);
        return res.json({ signedIn: !signOut });
      }
    }
    if (action === 'support-queue' || action === 'support-staff-ticket' || action === 'support-mail-retry') {
      const staff = production ? principal?.staff : readStaffSession(req.headers.cookie, tenant);
      if (!staff) throw new RequestError(403, 'Staff access is required for this tenant.');
      if (req.method === 'POST' && action === 'support-mail-retry') {
        return res.json(await deliverSupportMail(tenant, '', { staff }));
      }
      const result = await scoped(tenant, '', client => {
        if (req.method === 'GET' && action === 'support-queue') return supportQueue(client, req.query);
        if (req.method === 'GET' && action === 'support-staff-ticket') {
          return loadSupportTicket(client, req.query.id, { staff: true });
        }
        if (req.method === 'POST' && action === 'support-staff-ticket') {
          return updateSupportTicket(client, { id: staff, role: 'staff' }, req.body ?? {});
        }
        throw new RequestError(404, 'Endpoint unavailable.');
      }, { supportStaff: staff });
      if (req.method === 'POST' && action === 'support-staff-ticket' && req.body?.operation === 'reply') {
        await deliverSupportMail(tenant, '', { staff, ticketId: result.id, kind: 'staff-reply' });
      }
      return res.json(result);
    }
    if (!learner) throw new RequestError(principal ? 403 : 401,
      production ? 'Learner access is required for this tenant.' : 'Enter the preview before continuing.');
    if (production && req.method === 'GET' && action === 'learner-email-status') {
      return res.json({ verified: Boolean(await resolveVerifiedLearnerEmail(tenant, learner, production)) });
    }
    if (production && (action === 'report-email' || action === 'report-email-attachment')) {
      throw new RequestError(404, 'Endpoint unavailable.');
    }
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
      if (req.method === 'POST' && action === 'support-ticket') {
        return updateSupportTicket(client, { id: learner, role: 'learner' }, req.body ?? {});
      }
      if (req.method === 'GET' && action === 'support-context') return supportContext(client, req.query);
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
    if (req.method === 'POST' && action === 'support-tickets') {
      await deliverSupportMail(tenant, learner, { ticketId: result.id, kind: 'new-ticket' });
    }
    return res.json(result);
  } catch (error) {
    if (error instanceof RequestError) return res.status(error.status).json({ error: error.message });
    console.error('Simulator request failed', { code: error.code ?? 'unexpected' });
    return res.status(500).json({ error: 'The simulator is temporarily unavailable.' });
  }
}
