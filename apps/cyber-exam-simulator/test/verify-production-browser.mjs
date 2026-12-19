import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolveCname } from 'node:dns/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { createClerkClient, verifyToken } from '@clerk/backend';
import { chromium } from 'playwright';
import { verifiedPrimaryEmail } from '../server/production-identity.mjs';

const origin = 'https://exam.acceleratorsdk.com';
const accounts = [
  {
    tenant: 'trial-lab', otherTenant: 'basic-lab', email: 'exam-smoke-fieldstone@example.com',
    billingName: 'Fieldstone Portal Smoke Learner'
  },
  {
    tenant: 'basic-lab', otherTenant: 'trial-lab', email: 'exam-smoke-northline@example.com',
    billingName: 'Northline Portal Smoke Learner'
  }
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

async function verifyEntry(browser, clerk, frontend, account, entry, exercise) {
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
      if (exercise) {
        stage = 'exercising the requested smoke flow';
        await exercise(context, authorization, page);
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

function sampleRequester(context, authorization, tenant) {
  const base = `${origin}/api/v1/tenants/${tenant}`;
  return async function request(action, data, status = 200) {
    const response = await context.request.fetch(`${base}/${action}`, {
      method: data ? 'POST' : 'GET',
      headers: { Authorization: authorization, ...(data && { Origin: origin }) },
      ...(data && { data }),
      maxRedirects: 0
    });
    assert.equal(response.status(), status, action);
    return response.json();
  };
}

async function verifyExamResume(context, authorization, page, tenant) {
  const request = sampleRequester(context, authorization, tenant);
  const dashboard = `${origin}/t/${tenant}`;
  const api = `${origin}/api/v1/tenants/${tenant}`;
  const viewports = [
    { name: 'Desktop', width: 1180, height: 734 },
    { name: 'iPad', width: 820, height: 1094 },
    { name: 'Phone', width: 390, height: 844 }
  ];
  const history = await request('history');
  assert.ok(!history.some(attempt => attempt.status === 'active'), 'Fixture learner already has an active exam');
  let started;
  let cleanupAuthorization = authorization;
  let stage = 'starting the timed exam';
  try {
    await page.setViewportSize({ width: 1180, height: 734 });
    await page.goto(dashboard, { waitUntil: 'domcontentloaded' });
    await page.getByRole('link', { name: 'Browse practice exams', exact: true }).click();
    await page.getByRole('button', { name: 'Start exam for ISC2 Certified in Cybersecurity', exact: true }).click();
    const [startResponse] = await Promise.all([
      page.waitForResponse(response => response.url() === api + '/start' && response.request().method() === 'POST'),
      page.getByRole('button', { name: 'Begin exam', exact: true }).click()
    ]);
    assert.equal(startResponse.status(), 200);
    started = await startResponse.json();
    assert.match(started.id, /^[0-9a-f-]{36}$/i);
    console.log(`Resume smoke attempt: ${tenant} ${started.id}`);
    assert.equal(started.status, 'active');
    assert.equal(started.mode, 'exam');
    cleanupAuthorization = await startResponse.request().headerValue('authorization') ?? cleanupAuthorization;
    await page.getByRole('button', { name: 'Save and leave', exact: true }).click();
    await page.getByRole('button', { name: 'Resume exam for ISC2 Certified in Cybersecurity', exact: true }).waitFor();
    await page.goto(dashboard, { waitUntil: 'domcontentloaded' });

    for (const { name, width, height } of viewports) {
      stage = `resuming on ${name}`;
      await page.setViewportSize({ width, height });
      await page.reload({ waitUntil: 'domcontentloaded' });
      const [resumeResponse] = await Promise.all([
        page.waitForResponse(response => response.url() === api + '/attempt?id=' + started.id && response.request().method() === 'GET'),
        page.getByRole('button', { name: 'Resume exam', exact: true }).click()
      ]);
      assert.equal(resumeResponse.status(), 200);
      cleanupAuthorization = await resumeResponse.request().headerValue('authorization') ?? cleanupAuthorization;
      const resumed = await resumeResponse.json();
      assert.equal(resumed.id, started.id);
      assert.equal(resumed.status, 'active');
      assert.equal(resumed.deadline, started.deadline);
      assert.equal(resumed.cursor, started.cursor);
      assert.equal(resumed.question.id, started.question.id);
      await page.getByRole('heading', { name: started.question.prompt, exact: true }).waitFor();
      await page.getByRole('button', { name: 'Save and leave', exact: true }).click();
      await page.getByRole('button', { name: 'Resume exam', exact: true }).waitFor();
      console.log(`${name} ${width}×${height}: reopened the same active timed exam and saved it again.`);
    }
  } catch (error) {
    console.error(`Resume check failed while ${stage} (${networkCode(error)}).`);
    throw error;
  } finally {
    if (started?.id) {
      const cleanup = sampleRequester(context, cleanupAuthorization, tenant);
      const current = await cleanup('attempt?id=' + started.id);
      if (current.status === 'active') {
        await cleanup('attempt', { id: current.id, revision: current.revision, operation: 'abandon' });
      }
      const after = await cleanup('history');
      assert.equal(after.find(attempt => attempt.id === started.id)?.status, 'abandoned');
      console.log(`Resume smoke attempt abandoned without scoring: ${tenant} ${started.id}`);
    }
  }
}

async function verifyFreeSamples(context, authorization, tenant, { checkPaidDenial = false, checkout = false } = {}) {
  const request = sampleRequester(context, authorization, tenant);
  const catalog = await request('catalog');
  const billing = await request('billing-status');
  assert.equal(catalog.signedIn, true);
  assert.equal(billing.hasPaidAccess, false);
  assert.equal(billing.canCheckout, checkout);
  const history = await request('history');
  assert.ok(!history.some(attempt => attempt.status === 'active'), 'Fixture learner already has an active exam');

  for (const track of ['comptia-cloud', 'comptia-security']) {
    try {
      const sample = catalog.tracks.find(item => item.id === track);
      assert.deepEqual([sample.exam, sample.study, sample.examCount, sample.studyLimit], [true, true, 5, 5]);
      assert.deepEqual([sample.subscription.exam, sample.subscription.study, sample.subscription.examCount], [false, false, 0]);
      if (checkPaidDenial) await request('start', { track, mode: 'study', tier: 'subscription', count: 1 }, 403);
      let study = await request('start', { track, mode: 'study', count: 5 });
      assert.equal(study.tier, 'free');
      assert.equal(study.count, 5);
      const ids = new Set();
      for (let index = 0; index < study.count; index++) {
        if (index) study = await request('attempt', { id: study.id, revision: study.revision, operation: 'move', value: index });
        assert.match(study.question.id, new RegExp(`^${track}-sample-v1-[1-5]$`));
        assert.equal(study.question.options.length, 4);
        assert.equal(Object.hasOwn(study.question, 'correct'), false);
        ids.add(study.question.id);
      }
      assert.equal(ids.size, 5);
      const revealed = await request('attempt', { id: study.id, revision: study.revision, operation: 'reveal' });
      assert.ok(Number.isInteger(revealed.question.correct) && revealed.question.explanation);

      const exam = await request('start', { track, mode: 'exam' });
      try {
        assert.equal(exam.tier, 'free');
        assert.equal(exam.count, 5);
        assert.match(exam.question.id, new RegExp(`^${track}-sample-v1-[1-5]$`));
        assert.equal(Object.hasOwn(exam.question, 'correct'), false);
      } finally {
        const abandoned = await request('attempt', { id: exam.id, revision: exam.revision, operation: 'abandon' });
        assert.equal(abandoned.status, 'abandoned');
      }
    } catch (error) {
      console.error(`${tenant} ${track}: ${error instanceof assert.AssertionError ? error.message : 'sample request failed'}`);
      throw error;
    }
    console.log(`${tenant} ${track}: verified all five free study items, answer reveal, timed start, and subscriber bank unavailable.`);
  }
  console.log(`${tenant}: authenticated learner checkout is ${checkout ? 'enabled' : 'disabled'}.`);
}

async function verifyPublicCheckout(context, authorization, page, tenant) {
  let stage = 'checking the learner billing button';
  try {
    await page.getByRole('button', { name: 'Subscribe with Stripe', exact: true }).waitFor();
    stage = 'creating and validating a live Checkout Session';
    // Hold the response in the request context so navigation cannot dispose of its body.
    const request = sampleRequester(context, authorization, tenant);
    const { url } = await request('billing-checkout', {});
    const checkoutUrl = new URL(url);
    assert.equal(checkoutUrl.origin, 'https://checkout.stripe.com');
    assert.ok(checkoutUrl.pathname.split('/').some(part => part.startsWith('cs_live_')));
    console.log(`${tenant}: production returned a live Stripe Checkout Session.`);

    stage = 'loading the hosted Stripe page';
    const checkout = await context.newPage();
    const response = await checkout.goto(checkoutUrl.href, { waitUntil: 'commit', timeout: 45_000 });
    assert.equal(response?.status(), 200);
    assert.equal(new URL(checkout.url()).origin, checkoutUrl.origin);
    console.log(`${tenant}: the hosted Stripe page returned HTTP 200.`);

    stage = 'reading the product, USD price, and monthly interval';
    await checkout.getByRole('heading', { name: /Exam Simulator Subscription/i }).waitFor({ timeout: 45_000 });
    await checkout.waitForFunction(() => {
      const text = document.body.innerText;
      return /(?:^|[^\p{Letter}$])(?:US\s*)?\$\s*9\.99\b/u.test(text) &&
        /(?:per|every|\/)\s*(?:1\s+)?month\b|\bmonthly\b/i.test(text);
    }, undefined, { timeout: 45_000 });
    console.log(`${tenant}: live Stripe Checkout displayed the $9.99 USD monthly offer. No payment attempted.`);
  } catch (error) {
    // Playwright errors may include the session URL. Keep it out of workflow logs.
    console.error(`${tenant}: hosted checkout check failed while ${stage} (${networkCode(error)}).`);
    throw error;
  }
}

async function verifyCustomerPortal(context, authorization, page, account) {
  const { tenant, otherTenant, billingName } = account;
  const otherBillingName = accounts.find(entry => entry.tenant === otherTenant).billingName;
  const billingUrl = `${origin}/t/${tenant}/billing`;
  let stage = 'checking billing controls and cross-tenant portal denial';
  try {
    await page.getByRole('button', { name: 'Manage billing', exact: true }).waitFor();
    const request = sampleRequester(context, authorization, tenant);
    const status = await request('billing-status');
    assert.equal(status.canCheckout, true, 'Public checkout remains enabled');
    await sampleRequester(context, authorization, otherTenant)('billing-portal', {}, 403);
    console.log(`${tenant}: portal creation for the other tenant returned HTTP 403.`);

    stage = 'loading the live Stripe customer portal';
    const { url } = await request('billing-portal', {});
    const portalUrl = new URL(url);
    assert.equal(portalUrl.origin, 'https://billing.stripe.com');
    const portal = await context.newPage();
    const response = await portal.goto(portalUrl.href, { waitUntil: 'commit', timeout: 45_000 });
    assert.equal(response?.status(), 200);
    assert.equal(new URL(portal.url()).origin, portalUrl.origin);

    stage = 'checking the visible billing identity';
    await portal.getByText(billingName, { exact: true }).first().waitFor({ timeout: 30_000 });
    assert.ok(!(await portal.locator('body').innerText()).includes(otherBillingName));
    console.log(`${tenant}: Stripe displayed only the expected fixture billing name.`);

    stage = 'following the portal return link';
    await Promise.all([
      portal.waitForURL(billingUrl, { waitUntil: 'commit', timeout: 30_000 }),
      portal.locator(`a[href="${billingUrl}"]`).first().click({ timeout: 30_000 })
    ]);
    await portal.getByRole('heading', { name: 'Billing', exact: true }).waitFor();
    await portal.getByRole('button', { name: 'Manage billing', exact: true }).waitFor();
    console.log(`${tenant}: returned to the assigned tenant billing page. No payment or portal edits attempted.`);
  } catch (error) {
    console.error(`${tenant}: customer portal check failed while ${stage} (${networkCode(error)}).`);
    throw error;
  }
}

async function waitForRolloutGrant(context, authorization, tenant) {
  const request = sampleRequester(context, authorization, tenant);
  const deadline = Date.now() + 35_000;
  do {
    const billing = await request('billing-status');
    assert.equal(billing.canCheckout, false);
    if (billing.hasPaidAccess) return;
    await delay(2_000);
  } while (Date.now() < deadline);
  throw new Error('Temporary Northline test grant did not arrive after the free checks.');
}

async function verifySubscriberBanks(context, authorization, tenant) {
  const request = sampleRequester(context, authorization, tenant);
  const catalog = await request('catalog');
  const billing = await request('billing-status');
  assert.equal(catalog.signedIn, true);
  assert.equal(billing.canCheckout, false);
  assert.equal(billing.hasPaidAccess, true);
  assert.ok(!(await request('history')).some(attempt => attempt.status === 'active'),
    'Fixture learner already has an active exam');

  for (const [track, key] of [['comptia-cloud', 'cv0-004'], ['comptia-security', 'sy0-701']]) {
    const entry = catalog.tracks.find(item => item.id === track);
    assert.deepEqual([entry.examCount, entry.subscription.examCount, entry.subscription.studyLimit,
      entry.subscription.locked], [5, 90, 90, false]);
    const prefix = new RegExp(`^${key}-bank-v1-`);
    const exam = await request('start', { track, mode: 'exam', tier: 'subscription' });
    try {
      assert.equal(exam.tier, 'subscription');
      assert.equal(exam.count, 90);
      assert.match(exam.question.id, prefix);
      assert.equal(Object.hasOwn(exam.question, 'correct'), false);
    } finally {
      const abandoned = await request('attempt', { id: exam.id, revision: exam.revision, operation: 'abandon' });
      assert.equal(abandoned.status, 'abandoned');
    }
    const study = await request('start', { track, mode: 'study', count: 90, tier: 'subscription' });
    assert.equal(study.tier, 'subscription');
    assert.equal(study.count, 90);
    assert.match(study.question.id, prefix);
    assert.equal(Object.hasOwn(study.question, 'correct'), false);
    const revealed = await request('attempt', { id: study.id, revision: study.revision, operation: 'reveal' });
    assert.ok(Number.isInteger(revealed.question.correct) && revealed.question.explanation);
    console.log(`${tenant} ${track}: verified the 90-question subscriber exam and study bank with answer reveal.`);
  }
  console.log(`${tenant}: authenticated learner checkout is disabled.`);
}

async function main() {
  const clerk = createClerkClient({ secretKey });
  const frontend = await checkConfiguration(clerk);
  const browser = await chromium.launch();
  try {
    const live = process.env.EXAM_RUN_SUPPORT_LIVE === 'true';
    const bankCanary = process.env.EXAM_RUN_BANK_CANARY === 'true';
    const samples = process.env.EXAM_RUN_FREE_SAMPLES === 'true';
    const resume = process.env.EXAM_RUN_RESUME_EXAM === 'true';
    const publicCheckout = process.env.EXAM_RUN_PUBLIC_CHECKOUT === 'true';
    const customerPortal = process.env.EXAM_RUN_CUSTOMER_PORTAL === 'true';
    const rollout = process.env.EXAM_RUN_SUBSCRIBER_ROLLOUT === 'true';
    if ([bankCanary, samples, resume, publicCheckout, customerPortal, rollout, live, process.env.EXAM_RUN_SUPPORT_CANARY === 'true'].filter(Boolean).length > 1) {
      throw new Error('Select only one production smoke test mode.');
    }
    if (live || process.env.EXAM_RUN_SUPPORT_CANARY === 'true') {
      return await verifySupportMail(browser, clerk, frontend, live);
    }
    let passed = true;
    for (const account of resume ? accounts.slice(0, 1) : accounts) {
      const { data } = await clerk.users.getUserList({ emailAddress: [account.email], limit: 2 });
      if (data.length !== 1 || !data[0].emailAddresses.some(address => address.emailAddress === account.email)) {
        console.error(`${account.tenant}: existing Clerk smoke account was not found.`);
        passed = false;
        continue;
      }
      const learnerOnly = resume || samples || publicCheckout || customerPortal || bankCanary || rollout;
      const learnerEntry = publicCheckout || customerPortal ? { ...accessPaths[0], route: 'billing' } : accessPaths[0];
      for (const entry of learnerOnly ? [learnerEntry] : accessPaths) {
        const exercise = learnerOnly ? async (context, auth, page) => {
          if (resume) return verifyExamResume(context, auth, page, account.tenant);
          if (customerPortal) return verifyCustomerPortal(context, auth, page, account);
          if (bankCanary && account.tenant === 'basic-lab') {
            return verifySubscriberBanks(context, auth, account.tenant);
          }
          await verifyFreeSamples(context, auth, account.tenant, {
            checkPaidDenial: bankCanary || rollout || publicCheckout,
            checkout: publicCheckout
          });
          if (publicCheckout) await verifyPublicCheckout(context, auth, page, account.tenant);
          if (rollout && account.tenant === 'basic-lab') {
            await waitForRolloutGrant(context, auth, account.tenant);
            await verifySubscriberBanks(context, auth, account.tenant);
          }
        } : undefined;
        if (!await verifyEntry(browser, clerk, frontend, { ...account, userId: data[0].id }, entry, exercise)) passed = false;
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
