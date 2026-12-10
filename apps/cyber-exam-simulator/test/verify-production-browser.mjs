import { createClerkClient, verifyToken } from '@clerk/backend';
import { chromium } from 'playwright';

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

async function checkConfiguration() {
  const catalogResponse = await fetch(origin + '/api/v1/tenants/trial-lab/catalog');
  if (!catalogResponse.ok) throw new Error();
  const { publishableKey } = await catalogResponse.json();
  if (!publishableKey?.startsWith('pk_live_')) throw new Error();

  const hostname = Buffer.from(publishableKey.slice('pk_live_'.length), 'base64').toString().slice(0, -1);
  if (!/^[a-z0-9.-]+$/i.test(hostname)) throw new Error();
  return new URL('https://' + hostname).origin;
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

async function verifyEntry(browser, clerk, frontend, account, entry) {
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
    const close = page.getByRole('button', { name: 'Close modal', exact: true });
    await close.waitFor();
    await close.click();
    await close.waitFor({ state: 'hidden' });

    stage = 'preparing the one-time sign-in';
    const { token: testingToken } = await clerk.testingTokens.createTestingToken();
    await context.route('**/*', route => {
      const request = route.request();
      if (new URL(request.url()).searchParams.has('__clerk_ticket')) return route.abort();
      const { referer, ...headers } = request.headers();
      return referer?.includes('__clerk_ticket=')
        ? route.fallback({ headers: { ...headers, referer: destination } })
        : route.fallback();
    });
    await context.route(url => url.origin === frontend && url.pathname === '/v1/client/sign_ins', route => {
      const url = new URL(route.request().url());
      url.searchParams.set('__clerk_testing_token', testingToken);
      return route.fallback({ url: url.href });
    });

    const { token } = await clerk.signInTokens.createSignInToken({ userId, expiresInSeconds: 120 });
    // Clerk's modal reads the ticket on mount. Keep it out of navigation and HTTP logs.
    await page.evaluate(ticket => {
      const url = new URL(location.href);
      url.searchParams.set('__clerk_ticket', ticket);
      history.replaceState(history.state, '', url);
    }, token);

    stage = 'completing sign-in and returning to the original route';
    const catalog = `${origin}/api/v1/tenants/${tenant}/catalog`;
    const [, authenticatedRequest] = await Promise.all([
      page.waitForResponse(response => response.url() === destination && response.request().isNavigationRequest()),
      page.waitForRequest(async request => request.url() === catalog &&
        (await request.headerValue('authorization'))?.startsWith('Bearer ')),
      button.click()
    ]);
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

async function main() {
  const frontend = await checkConfiguration();
  const clerk = createClerkClient({ secretKey });
  const browser = await chromium.launch();
  try {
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
