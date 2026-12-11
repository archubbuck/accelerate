import { randomUUID } from 'node:crypto';
import { resolveCname } from 'node:dns/promises';
import { createClerkClient, verifyToken } from '@clerk/backend';
import { chromium } from 'playwright';
import { verifiedPrimaryEmail } from '../server/production-identity.mjs';

const origin = 'https://exam.acceleratorsdk.com';
const accounts = [
  { tenant: 'trial-lab', otherTenant: 'basic-lab', email: 'exam-smoke-fieldstone@example.com' },
  { tenant: 'basic-lab', otherTenant: 'trial-lab', email: 'exam-smoke-northline@example.com' }
];
const accessPaths = [
  { role: 'learner', route: 'exam-history', action: 'history' },
  { role: 'staff', route: 'support-queue', action: 'support-queue' }
];
const secretKey = process.env.CLERK_SECRET_KEY;
if (!secretKey?.startsWith('sk_live_')) {
  console.error('Set the production Clerk key in the protected GitHub Actions environment.');
  process.exit(1);
}

function networkCode(error) {
  const code = error.cause?.code ?? error.code ?? error.name;
  return typeof code === 'string' && /^[a-z0-9_]+$/i.test(code) ? code : 'unknown error';
}

async function checkConfiguration(clerk) {
  const catalogResponse = await fetch(origin + '/api/v1/tenants/trial-lab/catalog');
  if (!catalogResponse.ok) throw new Error();
  const { publishableKey } = await catalogResponse.json();
  if (!publishableKey?.startsWith('pk_live_')) throw new Error();

  const hostname = Buffer.from(publishableKey.slice('pk_live_'.length), 'base64').toString().slice(0, -1);
  if (!/^[a-z0-9.-]+$/i.test(hostname)) throw new Error();
  const frontend = 'https://' + hostname;
  const { data } = await clerk.domains.list();
  const domain = data.find(domain => domain.frontendApiUrl?.replace(/^https:\/\//, '').replace(/\/$/, '') === hostname);
  if (!domain) {
    console.error('The deployed Clerk frontend hostname is absent from the production Clerk instance.');
    throw new Error();
  }
  const target = domain.cnameTargets.find(entry => entry.host?.replace(/\.$/, '') === hostname);
  console.log(`Clerk expected frontend CNAME: ${target?.value ?? 'no hostname-specific target reported'}.`);
  try {
    const aliases = await resolveCname(hostname);
    console.log(`Public frontend CNAME: ${aliases.join(', ') || 'none'}.`);
  } catch (error) {
    console.error(`Public frontend CNAME lookup returned ${networkCode(error)}.`);
  }
  let environment;
  try {
    environment = await fetch(frontend + '/v1/environment', {
      headers: { Origin: origin },
      redirect: 'manual',
      signal: AbortSignal.timeout(12_000)
    });
  } catch (error) {
    console.error(`Clerk frontend connection failed with ${networkCode(error)}.`);
    throw new Error();
  }
  console.log(`Clerk frontend environment returned HTTP ${environment.status}.`);
  if (!environment.ok) throw new Error();
  return frontend;
}

async function checkAccess(context, tenant, action, authorization) {
  const response = await context.request.get(`${origin}/api/v1/tenants/${tenant}/${action}`, {
    headers: { Authorization: authorization },
    maxRedirects: 0
  });
  return response.status();
}

async function verifiedSession(token, userId) {
  const claims = await verifyToken(token, { secretKey, authorizedParties: [origin] });
  if (claims.sub !== userId || claims.azp !== origin || typeof claims.sid !== 'string') throw new Error();
  return claims.sid;
}

async function verifyEntry(browser, clerk, frontend, account, entry, runCanary) {
  const { tenant, otherTenant, userId } = account;
  const label = `${tenant} ${entry.role}`;
  const destination = `${origin}/t/${tenant}/${entry.route}?source=production-smoke`;
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  let stage = 'opening the Clerk form';
  let success = false;
  let sessionId;
  try {
    await page.goto(destination, { waitUntil: 'domcontentloaded' });
    const button = page.getByRole('button', { name: 'Sign in', exact: true });
    await button.click();
    const email = page.getByRole('textbox', { name: 'Email address' });
    await email.fill(account.email);

    stage = 'preparing the one-time sign-in';
    const { token: testingToken } = await clerk.testingTokens.createTestingToken();
    const { token } = await clerk.signInTokens.createSignInToken({ userId, expiresInSeconds: 120 });
    const isClerkSignIn = request => {
      const url = new URL(request.url());
      return request.method() === 'POST' && url.origin === frontend && url.pathname === '/v1/client/sign_ins';
    };
    await context.route(url => url.origin === frontend && url.pathname === '/v1/client/sign_ins', async route => {
      const request = route.request();
      if (!isClerkSignIn(request)) return route.fallback();

      // Send the sign-in ticket as the first factor for this fixture account.
      const url = new URL(request.url());
      url.searchParams.set('__clerk_testing_token', testingToken);
      const contentType = await request.headerValue('content-type') ?? '';
      const params = { strategy: 'ticket', ticket: token };
      const postData = contentType.includes('application/json')
        ? JSON.stringify(params)
        : new URLSearchParams(params).toString();
      return route.continue({ url: url.href, postData });
    });

    stage = 'submitting the Clerk form';
    const catalog = `${origin}/api/v1/tenants/${tenant}/catalog`;
    const signIn = page.waitForResponse(response => isClerkSignIn(response.request()));
    const returned = Promise.all([
      page.waitForResponse(response => response.url() === destination && response.request().isNavigationRequest()),
      page.waitForRequest(async request => request.url() === catalog &&
        (await request.headerValue('authorization'))?.startsWith('Bearer '))
    ]);
    // Register both event listeners before submitting, including when Clerk responds immediately.
    const returnResult = returned.catch(() => undefined);
    const [signInResponse] = await Promise.all([
      signIn,
      page.getByRole('button', { name: 'Continue', exact: true }).click()
    ]);
    if (!signInResponse.ok()) {
      console.error(`${label}: Clerk sign-in returned HTTP ${signInResponse.status()}.`);
      throw new Error();
    }

    stage = 'returning to the original route with an active session';
    const result = await returnResult;
    if (!result) throw new Error();
    const [, authenticatedRequest] = result;
    await page.waitForURL(destination);
    const authorization = await authenticatedRequest.headerValue('authorization');
    sessionId = await verifiedSession(authorization.slice('Bearer '.length), userId);

    stage = 'checking both tenants with the same authenticated session';
    const own = await checkAccess(context, tenant, entry.action, authorization);
    const other = await checkAccess(context, otherTenant, entry.action, authorization);
    if (own !== 200 || other !== 403) {
      console.error(`${label}: expected HTTP 200 in the assigned tenant and 403 in the other tenant, got ${own} and ${other}.`);
    } else {
      console.log(`${label}: returned to the original route, own tenant allowed, other tenant denied.`);
      if (runCanary) {
        stage = 'exercising the authorized support action';
        await runCanary(context, authorization);
      }
      success = true;
    }
  } catch {
    console.error(`${label}: failed while ${stage}.`);
  } finally {
    try {
      if (!sessionId) {
        const cookie = (await context.cookies(origin)).find(({ name }) => name === '__session');
        if (cookie) sessionId = await verifiedSession(cookie.value, userId);
      }
    } catch {
      // The sign-in may have failed before a session was issued.
    }
    try {
      if (sessionId) await clerk.sessions.revokeSession(sessionId);
    } catch {
      console.error(`${label}: failed to revoke the smoke-test session.`);
      success = false;
    } finally {
      await context.close();
    }
  }
  return success;
}

async function verifySupportMail(browser, clerk, frontend, live) {
  const config = JSON.parse(process.env.EXAM_SUPPORT_CANARY_RUN ?? '{}');
  if (live) {
    config.ticketKey = randomUUID();
    config.replyKey = randomUUID();
  }
  const account = accounts.find(({ tenant }) => tenant === config.tenant);
  const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  if (!account || ![config.ticketKey, config.replyKey].every(key => uuid.test(key))
    || typeof config.learnerEmail !== 'string' || !config.learnerEmail.includes('@')) throw new Error();

  const [learner, staff] = await Promise.all([config.learnerEmail, account.email].map(async email => {
    const { data } = await clerk.users.getUserList({ emailAddress: [email], limit: 2 });
    return data.length === 1 ? data[0] : null;
  }));
  if (!learner || !staff || learner.id === staff.id
    || verifiedPrimaryEmail(learner)?.toLowerCase() !== config.learnerEmail.toLowerCase()) {
    console.error('The approved support test learner must have the specified verified primary email in production Clerk.');
    return false;
  }

  const base = `${origin}/api/v1/tenants/${account.tenant}`;
  const post = async (context, authorization, action, data) => {
    const response = await context.request.post(`${base}/${action}`, {
      headers: { Authorization: authorization, Origin: origin },
      data,
      maxRedirects: 0
    });
    if (!response.ok()) {
      console.error(`Support ${action} returned HTTP ${response.status()}.`);
      throw new Error();
    }
    return response.json();
  };

  let ticket;
  const created = await verifyEntry(browser, clerk, frontend, { ...account, email: config.learnerEmail, userId: learner.id },
    accessPaths[0], async (context, authorization) => {
      const response = await context.request.get(`${base}/learner-email-status`, {
        headers: { Authorization: authorization }, maxRedirects: 0
      });
      if (!response.ok() || (await response.json()).verified !== true) throw new Error();
      ticket = await post(context, authorization, 'support-tickets', {
        subject: live ? 'Live support notification verification' : 'Production notification canary', description: 'Synthetic new-ticket notification test.',
        category: 'exam', priority: 'medium', submissionKey: config.ticketKey
      });
      if (!uuid.test(ticket.id)) throw new Error();
      console.log(`Created the approved synthetic support ticket ${ticket.reference}.`);
    });

  if (!created) return false;
  return verifyEntry(browser, clerk, frontend, { ...account, userId: staff.id }, accessPaths[1],
    async (context, authorization) => {
      await post(context, authorization, 'support-staff-ticket', {
        id: ticket.id, operation: 'reply', message: 'Synthetic staff-reply notification test.', submissionKey: config.replyKey
      });
      console.log('Posted the approved synthetic staff reply. Confirm provider acceptance and inbox receipt separately.');
    });
}

async function main() {
  const clerk = createClerkClient({ secretKey });
  const frontend = await checkConfiguration(clerk);
  const browser = await chromium.launch();
  try {
    const live = process.env.EXAM_RUN_SUPPORT_LIVE === 'true';
    if (live || process.env.EXAM_RUN_SUPPORT_CANARY === 'true') {
      return await verifySupportMail(browser, clerk, frontend, live);
    }
    let passed = true;
    for (const account of accounts) {
      const { data } = await clerk.users.getUserList({ emailAddress: [account.email], limit: 2 });
      if (data.length !== 1 || !data[0].emailAddresses.some(address => address.emailAddress === account.email)) {
        console.error(`${account.tenant}: existing Clerk smoke account was not found.`);
        passed = false;
        continue;
      }
      for (const entry of accessPaths) {
        if (!await verifyEntry(browser, clerk, frontend, { ...account, userId: data[0].id }, entry)) passed = false;
      }
    }
    return passed;
  } finally {
    await browser.close();
  }
}

try {
  if (!await main()) process.exitCode = 1;
} catch {
  console.error('Could not initialize the production browser check. Check the deployment, Clerk instance, and runner setup.');
  process.exitCode = 1;
}
