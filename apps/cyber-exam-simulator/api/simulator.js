import { changeRole, previewRolePrincipal, productionSupportPermissions, readRoles } from '../server/role-management.mjs';
import { readCertifications, managementList, manageCertification } from '../server/certification-management.mjs';
import { createClerkClient } from '@clerk/backend';
import { randomUUID } from 'node:crypto';
import { billingAvailable, billingStatus, hasPaidExamAccess, startBilling, tenantLicenseRequest } from '../server/billing.mjs';
import { managedCatalog, questionManagement } from '../server/question-management.mjs';
import { certificationRoster } from '../server/certification-roster.mjs';
import { tenants, policyFor, catalogFor } from '../server/catalog.mjs';
import { createFeedback, learnerFeedbackItem, listFeedback, staffFeedbackItem, staffFeedbackQueue } from '../server/feedback.mjs';
import { assignSupportTicket, latestAssignment } from '../server/support-assignment.mjs';
import { acceptInvitation, cancelInvitation, inviteDigest, issueInvitation } from '../server/learner-invitations.mjs';
import { directory, updateUser, userAudit, userDetails } from '../server/user-management.mjs';
import { userProfile } from '../server/user-profile.mjs';
import { recordTenantSession, userActivity } from '../server/user-activity.mjs';
import { accessPolicy, hasLearnerAccess, readLearnerAccess } from '../server/learner-access.mjs';
import { adminSummary } from '../server/admin.mjs';
import { permissionCatalog } from '../server/permission-catalog.mjs';
import { scoped } from '../server/database.mjs';
import { clearStaffSession, newSession, newStaffSession, previewEnabled, readSession, readStaffPrincipal, staffPermissions, staffRoster } from '../server/session.mjs';
import { loadExamReport, renderExamPdf, renderReadinessPdf, reportFilename } from '../server/exam-report.mjs';
import { capturedAttachment, deliverReport } from '../server/report-email.mjs';
import { saveReadiness, readiness, progress, loadReadinessReport } from '../server/reporting.mjs';
import { RequestError, changeAttempt, history, loadAttempt, present, startAttempt } from '../server/attempts.mjs';
import { deliverSupportMail } from '../server/support-mail.mjs';
import { prepareSupportCanary } from '../server/production-support-canary.mjs';
import { productionIdentityConfig, productionMembership, productionPrincipal, resolveVerifiedLearnerEmail, verifiedPrimaryEmail } from '../server/production-identity.mjs';
import {
  createSupportTicket, loadSupportTicket, prepareLiveSupportReply, supportContext, supportHistory, supportQueue, updateSupportTicket
} from '../server/support.mjs';

function staffContext(staff, permission, missingStatus = 401) {
  if (!staff) throw new RequestError(missingStatus, 'Staff access is required for this tenant.');
  if (!staff.permissions.includes(permission)) throw new RequestError(403, 'You do not have permission to use this tool.');
  return staff;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    const production = productionIdentityConfig();
    if (!production && !previewEnabled()) throw new RequestError(404, 'Simulator unavailable.');
    const { tenant, action } = req.query;
    if (typeof tenant !== 'string' || !Object.hasOwn(tenants, tenant)) throw new RequestError(404, 'Organization unavailable.');
    const settings = tenants[tenant];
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
    const previewLearner = production ? null : readSession(req.headers.cookie, tenant);
    const enrolledLearner = production ? principal?.learner : previewLearner;
    const learnerSettings = enrolledLearner
      ? await scoped(tenant, enrolledLearner, client => readLearnerAccess(client, enrolledLearner)) : null;
    const learner = hasLearnerAccess(learnerSettings) ? enrolledLearner : null;
    const policy = learner ? accessPolicy(settings, learnerSettings) : policyFor(settings);
    const previewStaff = production ? null : readStaffPrincipal(req.headers.cookie, tenant);
    const identityStaff = production ? (principal?.staff ? {
      id: principal.staff, permissions: principal.admin ? staffPermissions.admin : productionSupportPermissions
    } : null) : previewStaff ?? await previewRolePrincipal(tenant, learner);
    if (action === 'admin-certifications') {
      if (!['GET', 'POST'].includes(req.method)) throw new RequestError(405, 'Method unavailable.');
      const staff = staffContext(identityStaff, req.method === 'GET' ? 'admin.certifications.read' : 'admin.certifications.manage');
      return res.json(await scoped(tenant, '', async client => req.method === 'GET'
        ? { items: managementList(await readCertifications(client, tenant), !production || process.env.EXAM_PRODUCTION_SUBSCRIBER_BANKS_ENABLED === '1', tenant) }
        : manageCertification(client, tenant, req.body ?? {}), { rosterAdmin: staff.id }));
    }
    if (['catalog', 'start', 'attempt', 'certification-roster'].includes(action)) {
      policy.certifications = await scoped(tenant, '', client => readCertifications(client, tenant));
    }
    if (req.method === 'GET' && action === 'catalog') {
      const entitled = learner && await scoped(tenant, learner, hasPaidExamAccess);
      const catalog = catalogFor(policy, entitled, Boolean(production && entitled));
      const visibleTracks = learner ? await scoped(tenant, learner, client => managedCatalog(client, catalog)) : catalog;
      return res.json({
        ...settings, grants: policy.grants ?? settings.grants, policy: policyFor({ grants: policy.grants ?? settings.grants }),
        tracks: visibleTracks, signedIn: Boolean(learner), billingAvailable: billingAvailable(),
        adminWorkspace: identityStaff?.permissions.includes('admin.dashboard.read') ?? false,
        staffPermissions: identityStaff?.permissions ?? [],
        ...(production && { publishableKey: production.publishableKey, identitySignedIn: Boolean(principal) })
      });
    }
    if (action === 'profile') {
      if (!['GET', 'POST'].includes(req.method)) throw new RequestError(405, 'Method unavailable.');
      if (!learner && !identityStaff) throw new RequestError(403, 'Sign in to view your profile in this organization.');
      const membership = learner ? {
        grants: policy.grants,
        accessThrough: learnerSettings.accessThrough,
        subscriberAccess: await scoped(tenant, learner, hasPaidExamAccess)
      } : null;
      if (!production) {
        if (req.method !== 'GET') throw new RequestError(403, 'Profile updates require a personal account.');
        return res.json({ membership, profile: null });
      }
      const clerk = createClerkClient({ secretKey: production.secretKey });
      const profile = await userProfile(clerk, principal.subject, req.method === 'POST' ? req.body ?? {} : undefined);
      return res.json({ membership, profile });
    }
    if (action === 'user-activity') {
      if (req.method !== 'GET') throw new RequestError(405, 'This report is read-only.');
      const staff = staffContext(identityStaff, 'admin.users.read', 403);
      const clerk = production ? createClerkClient({ secretKey: production.secretKey }) : undefined;
      if (req.query.id == null) {
        return res.json(await scoped(tenant, '', client => directory(client, req.query, clerk, { peopleOnly: true }),
          { directoryAdmin: staff.id, rosterAdmin: staff.id }));
      }
      return res.json(await userActivity(tenant, staff.id, req.query.id, settings, clerk, req.query));
    }
    if (action === 'profile-session') {
      if (req.method !== 'POST' || !production) throw new RequestError(404, 'Endpoint unavailable.');
      const person = learner ?? identityStaff?.id;
      if (!person || !principal?.sessionId) throw new RequestError(403, 'Sign in to continue.');
      await recordTenantSession(tenant, person, principal.sessionId, req.body?.operation);
      return res.json({ saved: true });
    }
    if (req.method === 'POST' && action === 'session') {
      if (production) throw new RequestError(404, 'Endpoint unavailable.');
      if (previewLearner && !learner) throw new RequestError(403, 'Your learner access is unavailable.');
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
        return res.json({ signedIn: Boolean(identityStaff), identitySignedIn: Boolean(principal), permissions: identityStaff?.permissions ?? [] });
      }
      const secure = Boolean(process.env.VERCEL);
      if (req.method === 'GET') {
        const staff = identityStaff;
        return res.json({ signedIn: Boolean(staff), permissions: staff?.permissions ?? [] });
      }
      if (req.method === 'POST') {
        const signOut = req.body?.signOut === true;
        const cookie = signOut
          ? clearStaffSession(tenant, secure)
          : newStaffSession(tenant, req.body?.token, secure);
        if (!cookie) throw new RequestError(401, 'The staff access token is unavailable for this tenant.');
        res.setHeader('Set-Cookie', cookie);
        const staff = signOut ? null : readStaffPrincipal(cookie.split(';', 1)[0], tenant);
        return res.json({ signedIn: Boolean(staff), permissions: staff?.permissions ?? [] });
      }
    }
    if (action === 'admin-questions') {
      if (!['GET', 'POST'].includes(req.method)) throw new RequestError(405, 'Method unavailable.');
      const staff = staffContext(identityStaff, 'admin.questions.manage');
      return res.json(await scoped(tenant, '', client => questionManagement(client, tenant, staff.id, req.query, req.method === 'POST' ? req.body ?? {} : undefined), { questionAdmin: staff.id }));
    }
    if (action === 'certification-roster') {
      if (req.method !== 'GET') throw new RequestError(405, 'This roster is read-only.');
      const staff = staffContext(identityStaff, 'admin.certifications.read');
      const result = await scoped(tenant, '', client => certificationRoster(client, tenant, policy, req.query, { production: Boolean(production) }),
        { rosterAdmin: staff.id });
      if ('csv' in result) {
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="certification-access.csv"');
        return res.end(result.csv);
      }
      return res.json(result);
    }
    if (action === 'admin-users') {
      if (!['GET', 'POST'].includes(req.method)) throw new RequestError(405, 'Method unavailable.');
      const body = req.body ?? {};
      const permission = req.method === 'GET' ? 'admin.users.read'
        : body.operation === 'update' ? 'admin.users.manage' : 'admin.users.invite';
      const staff = staffContext(identityStaff, permission);
      const clerk = production ? createClerkClient({ secretKey: production.secretKey }) : undefined;
      return res.json(await scoped(tenant, '', async client => {
        if (req.method === 'GET') {
          if (req.query.id == null) return directory(client, req.query, clerk);
          if (req.query.audit === 'invitation') return { audit: await userAudit(client, req.query.id) };
          return userDetails(client, req.query.id, settings, clerk);
        }
        switch (body.operation) {
          case 'update':
            await updateUser(client, tenant, settings, staff.id, body, Boolean(production));
            return { saved: true };
          case 'cancel-invitation':
            await cancelInvitation(client, tenant, staff.id, body.id);
            return { saved: true };
          case undefined:
          case 'invite':
            return issueInvitation(client, tenant, staff.id, body, clerk);
          default:
            throw new RequestError(400, 'Choose an available user action.');
        }
      }, { directoryAdmin: staff.id, rosterAdmin: staff.id }));
    }
    if (action === 'admin-roles') {
      const staff = staffContext(identityStaff, 'admin.roles.manage', 403);
      if (!['GET', 'POST'].includes(req.method)) throw new RequestError(405, 'Method unavailable.');
      const clerk = production ? createClerkClient({ secretKey: production.secretKey }) : undefined;
      return res.json(await scoped(tenant, '', client => req.method === 'GET'
        ? readRoles(client, req.query, clerk)
        : changeRole(client, tenant, staff.id, req.body ?? {}, { production: Boolean(production), clerk,
          subject: production ? principal.subject : previewStaff ? null : `preview:${learner}` }),
        { directoryAdmin: staff.id, roleAdmin: staff.id, previewRoles: production ? '' : '1' }));
    }
    if (action === 'tenant-licenses') {
      const staff = staffContext(identityStaff, 'admin.users.manage', 403);
      const body = req.method === 'POST' ? req.body ?? {} : undefined;
      if (req.method !== 'GET' && req.method !== 'POST') throw new RequestError(405, 'Method unavailable.');
      if (body && !['checkout', 'resize', 'portal', 'assign', 'release'].includes(body.operation)) {
        throw new RequestError(400, 'Choose a license action.');
      }
      const clerk = !body && production ? createClerkClient({ secretKey: production.secretKey }) : undefined;
      const result = await scoped(tenant, '', client => tenantLicenseRequest(client, tenant, staff.id, body, clerk),
        { directoryAdmin: staff.id, tenantBilling: staff.id });
      if (result.error) throw new RequestError(result.status, result.error);
      return res.json(result);
    }
    if (req.method === 'POST' && action === 'accept-invitation') {
      const digest = inviteDigest(req.body?.token);
      if (production) {
        if (!principal) throw new RequestError(401, 'Sign in with the email that received the invitation.');
        if (principal.learner || principal.staff) throw new RequestError(409, 'This account already belongs to this tenant.');
        const clerk = createClerkClient({ secretKey: production.secretKey });
        const user = await clerk.users.getUser(principal.subject);
        const email = user.id === principal.subject ? verifiedPrimaryEmail(user) : null;
        if (!email) throw new RequestError(403, 'Verify your primary email before accepting the invitation.');
        const invitedLearner = randomUUID();
        await scoped(tenant, invitedLearner,
          client => acceptInvitation(client, tenant, invitedLearner, digest, { subject: principal.subject, email }),
          { inviteClaim: digest, identitySubject: principal.subject });
        return res.json({ signedIn: true });
      }
      if (previewLearner) throw new RequestError(409, 'Open the invitation in a private browser window to keep your current learner session.');
      const session = newSession(tenant, Boolean(process.env.VERCEL));
      await scoped(tenant, session.learner, client => acceptInvitation(client, tenant, session.learner, digest),
        { inviteClaim: digest });
      res.setHeader('Set-Cookie', session.cookie);
      return res.json({ signedIn: true });
    }
    if (action === 'admin-permissions') {
      if (req.method !== 'GET') throw new RequestError(405, 'The permission catalog is read-only.');
      staffContext(identityStaff, 'admin.dashboard.read', 403);
      return res.json(permissionCatalog(Boolean(production)));
    }
    if (action === 'admin-summary') {
      if (req.method !== 'GET') throw new RequestError(405, 'This dashboard is read-only.');
      const staff = staffContext(identityStaff, 'admin.dashboard.read');
      return res.json(await scoped(tenant, '', client => adminSummary(client, tenant), { dashboardReader: staff.id }));
    }
    if (req.method === 'GET' && action === 'admin-tenants') {
      staffContext(identityStaff, 'admin.dashboard.read');
      if (!production) return res.json([]);
      const adminTenants = await Promise.all(Object.entries(tenants).map(async ([slug, settings]) => {
        const allowed = slug === tenant || (await productionMembership(slug, principal.subject)).admin;
        return allowed ? { slug, name: settings.name } : null;
      }));
      return res.json(adminTenants.filter(Boolean));
    }
    if (action === 'feedback-queue' || action === 'feedback-staff-item') {
      const staff = staffContext(identityStaff, 'feedback.review', 403);
      const result = await scoped(tenant, '', client => {
        if (req.method === 'GET' && action === 'feedback-queue') return staffFeedbackQueue(client, req.query);
        if (action === 'feedback-staff-item' && ['GET', 'POST'].includes(req.method)) {
          return staffFeedbackItem(client, req.query.id, req.method === 'POST' ? staff.id : undefined);
        }
        throw new RequestError(404, 'Endpoint unavailable.');
      }, { supportStaff: staff.id });
      return res.json(result);
    }
    if (['support-queue', 'support-staff-ticket', 'support-mail-retry', 'support-assignment'].includes(action)) {
      const staff = staffContext(identityStaff, req.method === 'POST' ? 'support.update' : 'support.read', 403);
      if (req.method === 'POST' && action === 'support-mail-retry') {
        return res.json(await deliverSupportMail(tenant, '', { staff: staff.id }));
      }
      const roster = production ? [] : staffRoster(tenant);
      const isProductionReply = production && req.method === 'POST' && action === 'support-staff-ticket'
        && req.body?.operation === 'reply';
      const canary = isProductionReply
        ? await prepareSupportCanary(tenant, { id: staff.id, role: 'staff' }, req.body.submissionKey) : null;
      const replyRecipient = isProductionReply ? await prepareLiveSupportReply(tenant, staff.id, req.body.id) : null;
      const result = await scoped(tenant, '', async client => {
        if (req.method === 'GET' && action === 'support-queue') {
          return { ...await supportQueue(client, req.query, staff.id), roster };
        }
        if (!production && req.method === 'POST' && action === 'support-assignment') {
          return assignSupportTicket(client, staff.id, roster, req.body ?? {});
        }
        if (req.method === 'GET' && action === 'support-staff-ticket') {
          const ticket = await loadSupportTicket(client, req.query.id, { staff: true });
          return { ...ticket, ...await latestAssignment(client, ticket.id), roster };
        }
        if (req.method === 'POST' && action === 'support-staff-ticket') {
          return updateSupportTicket(client, { id: staff.id, role: 'staff' }, req.body ?? {}, canary, replyRecipient);
        }
        throw new RequestError(404, 'Endpoint unavailable.');
      }, { supportStaff: staff.id });
      if (req.method === 'POST' && action === 'support-staff-ticket' && req.body?.operation === 'reply') {
        await deliverSupportMail(tenant, '', { staff: staff.id, ticketId: result.id, kind: 'staff-reply' });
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
    if (req.method === 'GET' && action === 'billing-status') {
      return res.json(await scoped(tenant, learner, client => billingStatus(client, tenant, learner)));
    }
    if (req.method === 'POST' && ['billing-checkout', 'billing-portal'].includes(action)) {
      const result = await scoped(tenant, learner, client => startBilling(client, tenant, learner, action));
      if (result.error) throw new RequestError(result.status, result.error);
      return res.json(result);
    }
    if (req.method === 'POST' && action === 'report-email') {
      return res.json(await deliverReport(tenant, learner, req.body?.id, settings.name));
    }
    if (req.method === 'GET' && action === 'readiness-pdf') {
      const { id, variant, format } = req.query;
      const report = await scoped(tenant, learner, client => loadReadinessReport(client, id, variant));
      const pdf = await renderReadinessPdf(report, settings.name);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `${format === 'download' ? 'attachment' : 'inline'}; filename="readiness-${report.variant}-${id}.pdf"`);
      return res.end(pdf);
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
    const canary = production && req.method === 'POST' && action === 'support-tickets'
      ? await prepareSupportCanary(tenant, { id: learner, role: 'learner' }, req.body?.submissionKey) : null;
    const result = await scoped(tenant, learner, async client => {
      if (action === 'feedback') {
        if (req.method === 'GET') {
          return req.query.id == null
            ? listFeedback(client, req.query.before) : learnerFeedbackItem(client, req.query.id);
        }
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
        return createSupportTicket(client, tenant, learner, req.body ?? {}, canary);
      }
      if (req.method === 'GET' && action === 'attempt') return present(await loadAttempt(client, req.query.id, { policy }));
      if (req.method === 'POST' && action === 'start') {
        return startAttempt(client, tenant, learner, policy, req.body ?? {});
      }
      if (req.method === 'POST' && action === 'attempt') {
        const result = await changeAttempt(client, req.body ?? {}, policy);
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
