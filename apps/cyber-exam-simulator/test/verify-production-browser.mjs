import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolveCname } from 'node:dns/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { createClerkClient, verifyToken } from '@clerk/backend';
import { chromium } from 'playwright';
import { decodePDFRawStream, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { verifiedPrimaryEmail } from '../server/production-identity.mjs';
import { permissionCatalog } from '../server/permission-catalog.mjs';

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
    const deniedStatus = entry.deniedStatus ?? 403;
    if (own !== 200 || other !== deniedStatus) {
      console.error(`${label}: expected HTTP 200 in the assigned tenant and ${deniedStatus} in the other tenant, got ${own} and ${other}.`);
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

async function verifyDashboardNavigation(page, tenant) {
  const tenantPath = `/t/${tenant}`;
  const dashboardPath = `${tenantPath}/dashboard`;
  const dashboard = origin + dashboardPath;
  const heading = page.getByRole('heading', { name: 'Dashboard', exact: true });
  const menu = page.locator('#masthead-menu');
  const dashboardLink = menu.getByRole('link', { name: 'Dashboard', exact: true });
  for (const { name, width, height } of [
    { name: 'Desktop', width: 1180, height: 734 },
    { name: 'iPad', width: 820, height: 1094 },
    { name: 'Phone', width: 390, height: 844 }
  ]) {
    let stage = 'opening the Dashboard menu';
    try {
      await page.setViewportSize({ width, height });
      await page.goto(`${origin}${tenantPath}/exam-history`, { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: 'Menu', exact: true }).click();
      await dashboardLink.waitFor();
      assert.equal(await dashboardLink.getAttribute('href'), dashboardPath);
      assert.equal(await menu.getByRole('link', { name: 'Progress', exact: true }).count(), 0);

      stage = 'following the Dashboard menu link';
      await dashboardLink.click();
      await page.waitForURL(dashboard);
      await heading.waitFor();

      stage = 'opening old Progress bookmarks';
      for (const suffix of ['', '?source=bookmark#summary']) {
        await page.goto(`${origin}${tenantPath}/progress${suffix}`, { waitUntil: 'domcontentloaded' });
        await page.waitForURL(dashboard + suffix);
        await heading.waitFor();
      }
      console.log(`${tenant}, ${name} ${width}×${height}: Dashboard menu and /dashboard passed. Legacy Progress redirected and kept the bookmark query and fragment.`);
    } catch (error) {
      console.error(`${tenant}, ${name}: Dashboard verification failed while ${stage} (${networkCode(error)}).`);
      throw error;
    }
  }
}

async function verifyExamResume(context, authorization, page, tenant) {
  const request = sampleRequester(context, authorization, tenant);
  const dashboard = `${origin}/t/${tenant}/dashboard`;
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

async function verifyScoredProgress(context, authorization, page, tenant) {
  const dashboard = `${origin}/t/${tenant}/dashboard`;
  const api = `${origin}/api/v1/tenants/${tenant}`;
  const trackName = 'ISC2 Certified in Cybersecurity';
  const request = sampleRequester(context, authorization, tenant);
  const history = await request('history');
  assert.ok(!history.some(attempt => attempt.status === 'active'), 'Fixture learner already has an active exam');
  const before = (await request('progress')).all;
  const count = before.completed ? 1 : 2;
  assert.ok(before.completed + count <= 200, 'Fixture history exceeds the progress reporting window');
  const created = [];
  const submitted = [];
  let latestAuthorization = authorization;
  let stage = 'opening the practice catalog';
  try {
    for (let exam = 0; exam < count; exam++) {
      stage = `starting test attempt ${exam + 1}`;
      await page.goto(dashboard, { waitUntil: 'domcontentloaded' });
      await page.getByRole('link', { name: 'Browse practice exams', exact: true }).click();
      await page.getByRole('button', { name: `Start exam for ${trackName}`, exact: true }).click();
      const [startResponse] = await Promise.all([
        page.waitForResponse(response => response.url() === api + '/start' && response.request().method() === 'POST'),
        page.getByRole('button', { name: 'Begin exam', exact: true }).click()
      ]);
      assert.equal(startResponse.status(), 200);
      const attempt = await startResponse.json();
      assert.match(attempt.id, /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i);
      created.push(attempt.id);
      console.log(`Scored progress smoke attempt: ${tenant} ${attempt.id}`);
      assert.equal(attempt.status, 'active');
      assert.equal(attempt.mode, 'exam');
      assert.equal(attempt.track, 'isc2-cc');
      latestAuthorization = await startResponse.request().headerValue('authorization') ?? latestAuthorization;

      stage = `answering test attempt ${exam + 1}`;
      for (let question = 0; question < attempt.count; question++) {
        await page.getByText(`Question ${question + 1} of ${attempt.count}`, { exact: true }).waitFor();
        await page.getByRole('group', { name: 'Answer choices', exact: true }).getByRole('button').first().click();
        await page.getByText('Answer recorded.', { exact: true }).waitFor();
        if (question + 1 < attempt.count) await page.getByRole('button', { name: 'Next', exact: true }).click();
      }

      stage = `submitting test attempt ${exam + 1}`;
      await page.getByRole('button', { name: 'Finish exam', exact: true }).click();
      const [submitResponse] = await Promise.all([
        page.waitForResponse(response => response.url() === api + '/attempt' && response.request().method() === 'POST' &&
          response.request().postDataJSON()?.operation === 'submit'),
        page.getByRole('button', { name: 'Submit exam', exact: true }).click()
      ]);
      latestAuthorization = await submitResponse.request().headerValue('authorization') ?? latestAuthorization;
      assert.equal(submitResponse.status(), 200);
      const result = await submitResponse.json();
      assert.equal(result.id, attempt.id);
      assert.equal(result.status, 'submitted');
      assert.ok(Number.isInteger(result.score));
      submitted.push(result);
      await page.getByRole('heading', { name: 'Exam results', exact: true }).waitFor();
      console.log(`Scored progress smoke submitted: ${tenant} ${result.id} ${result.score}/${result.count}`);
    }

    stage = 'checking persisted scores and chart data';
    const after = (await sampleRequester(context, latestAuthorization, tenant)('progress')).all;
    assert.equal(after.completed, before.completed + count);
    const latest = submitted.at(-1);
    const latestScore = Math.round(latest.score * 100 / latest.count);
    assert.equal(after.latest, latestScore);
    assert.equal(after.attempts[0].id, latest.id);
    assert.ok(after.attempts.length >= 2);
    const examMonths = submitted.map(attempt => attempt.finishedAt.slice(0, 7));
    for (const month of new Set(examMonths)) {
      const beforeCount = before.months.find(item => item.month === month)?.count ?? 0;
      const afterCount = after.months.find(item => item.month === month)?.count ?? 0;
      assert.equal(afterCount, beforeCount + examMonths.filter(item => item === month).length);
    }
    const latestMonth = after.months.at(-1);

    const viewports = [
      { name: 'Desktop', width: 1180, height: 734 },
      { name: 'iPad', width: 820, height: 1094 },
      { name: 'Phone', width: 390, height: 844 }
    ];
    for (const { name, width, height } of viewports) {
      stage = `comparing populated progress on ${name}`;
      await page.setViewportSize({ width, height });
      const snapshots = [];
      for (const url of [dashboard, `${origin}/t/${tenant}/progress`]) {
        await page.goto(url, { waitUntil: 'domcontentloaded' });
        await page.waitForURL(dashboard);
        await page.getByRole('heading', { name: 'Dashboard', exact: true }).waitFor();
        const layout = page.locator('.progress-dashboard');
        const stats = layout.locator('.progress-stats dd');
        await stats.first().waitFor();
        const trend = layout.locator('.progress-trend');
        const monthly = layout.locator('.progress-monthly');
        await trend.locator('svg').waitFor();
        await monthly.locator('svg').waitFor();
        assert.ok(await trend.locator('svg circle').count() >= 2);
        assert.ok(await monthly.locator('svg rect').count() >= 1);
        const statsText = await stats.allTextContents();
        assert.deepEqual(statsText.slice(0, 4), [
          String(after.completed), `${after.average}%`, `${after.best}%`, `${latestScore}%`
        ]);
        const trendRows = await trend.locator('tbody tr').allTextContents();
        assert.equal(trendRows.length, after.attempts.length);
        assert.deepEqual(await trend.locator('tbody tr:last-child td').allTextContents(), [
          String(latestScore), String(after.attempts[0].accuracy)
        ]);
        assert.deepEqual(await monthly.locator('tbody tr:last-child td').allTextContents(), [String(latestMonth.count)]);
        const activity = layout.getByRole('region', { name: 'Recent exam activity', exact: true });
        const row = activity.locator('.history-row').first();
        assert.match(await row.innerText(), new RegExp(`· ${latestScore}%`));
        snapshots.push({
          stats: statsText,
          trend: trendRows,
          monthly: await monthly.locator('tbody tr').allTextContents(),
          activity: await activity.locator('.history-row').allTextContents()
        });

        const [review] = await Promise.all([
          page.waitForResponse(response => response.url() === api + '/attempt?id=' + latest.id && response.request().method() === 'GET'),
          row.getByRole('button', { name: /Review exam for ISC2 Certified in Cybersecurity/ }).click()
        ]);
        latestAuthorization = await review.request().headerValue('authorization') ?? latestAuthorization;
        assert.equal(review.status(), 200);
        assert.equal((await review.json()).id, latest.id);
        await page.getByRole('heading', { name: 'Exam results', exact: true }).waitFor();
      }
      assert.deepEqual(snapshots[0], snapshots[1]);
      console.log(`${name} ${width}×${height}: Dashboard and the legacy Progress link matched populated scores, both rendered charts, and recent activity for the same scored attempt.`);
    }
  } catch (error) {
    console.error(`Scored progress check failed while ${stage} (${networkCode(error)}).`);
    throw error;
  } finally {
    const cleanup = sampleRequester(context, latestAuthorization, tenant);
    for (const id of created) {
      if (submitted.some(attempt => attempt.id === id)) continue;
      const current = await cleanup('attempt?id=' + id);
      if (current.status === 'active') {
        await cleanup('attempt', { id, revision: current.revision, operation: 'abandon' });
      }
    }
  }
}

async function verifyReadinessReports(context, authorization, page, tenant) {
  const request = sampleRequester(context, authorization, tenant);
  const track = 'comptia-cloud';
  const title = 'CompTIA Cloud+';
  const history = await request('history');
  assert.ok(!history.some(attempt => attempt.status === 'active'), 'Fixture learner already has an active exam');
  const before = await request('readiness');
  assert.equal(before.eligible, true);
  const priorCount = before.counts.find(item => item.track === track)?.count ?? 0;
  const count = Math.max(1, before.required - priorCount);
  assert.ok(count <= 3);
  let active;
  let source;
  let stage = 'submitting short qualifying exams';
  try {
    for (let exam = 0; exam < count; exam++) {
      active = await request('start', { track, mode: 'exam' });
      assert.match(active.id, /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i);
      console.log(`Readiness smoke attempt: ${tenant} ${active.id}`);
      assert.equal(active.status, 'active');
      assert.equal(active.count, 5);
      for (let index = 0; index < active.count; index++) {
        active = await request('attempt', { id: active.id, revision: active.revision, operation: 'answer', value: 0 });
        if (index + 1 < active.count) {
          active = await request('attempt', { id: active.id, revision: active.revision, operation: 'move', value: index + 1 });
        }
      }
      active = await request('attempt', { id: active.id, revision: active.revision, operation: 'submit' });
      assert.equal(active.status, 'submitted');
      source = active.id;
      console.log(`Readiness smoke submitted: ${tenant} ${source}`);
      active = undefined;
    }
    stage = 'validating the saved certification and global snapshots';
    const after = await request('readiness');
    const report = after.reports.find(item => item.id === source);
    assert.ok(report);
    assert.equal(report.track, track);
    assert.equal(report.snapshot.period, 'Latest 3 submitted exams');
    assert.equal(report.snapshot.attemptCount, before.required);
    assert.equal(report.snapshot.global.all.period, 'All history');
    assert.equal(report.snapshot.global.recent.period, 'Last 30 days');
    console.log(`Readiness smoke report: ${tenant} ${report.id}`);

    for (const {name, width, height} of [
      {name: 'Desktop', width: 1180, height: 734},
      {name: 'iPad', width: 820, height: 1094},
      {name: 'Phone', width: 390, height: 844}
    ]) {
      await page.setViewportSize({width, height});
      await page.goto(`${origin}/t/${tenant}/readiness`, { waitUntil: 'domcontentloaded' });
      await page.getByRole('heading', {name: 'Readiness reports', exact: true}).waitFor();
      for (const {variant, label, summary} of [
        {variant: 'certification', label: title, summary: report.snapshot},
        {variant: 'all', label: 'All certifications', summary: report.snapshot.global.all},
        {variant: 'recent', label: 'All certifications', summary: report.snapshot.global.recent}
      ]) {
        const card = page.locator(`article[aria-labelledby="readiness-title-${report.id}-${variant}"]`);
        stage = `checking the ${variant} report on ${name}`;
        await card.getByRole('heading', {name: label, exact: true}).waitFor();
        assert.deepEqual(await card.locator('.readiness-stats dd').allTextContents(), [
          summary.readiness, `${summary.average}%`, String(summary.attemptCount), String(summary.questions)
        ]);
        assert.equal(await card.getByText(summary.period, {exact: true}).count(), 1);
        assert.equal(await card.getByText(summary.trend, {exact: true}).count(), 1);
        await card.getByRole('button', {name: 'View details', exact: true}).click();
        await card.getByRole('heading', {name: 'Domain performance', exact: true}).waitFor();
        await card.getByText(summary.domains[0].domain, {exact: true}).waitFor();

        stage = `viewing the ${variant} PDF on ${name}`;
        const view = card.getByRole('link', {name: 'View PDF', exact: true});
        const url = new URL(await view.getAttribute('href'), origin).href;
        const filename = `readiness-${variant}-${report.id}.pdf`;
        const [popup, inline] = await Promise.all([
          page.waitForEvent('popup'),
          context.waitForEvent('response', response => response.url() === url),
          view.click()
        ]);
        assert.equal(inline.status(), 200);
        assert.match(await inline.headerValue('content-type'), /^application\/pdf/);
        assert.equal(await inline.headerValue('content-disposition'), `inline; filename="${filename}"`);
        await popup.close();

        stage = `downloading the ${variant} PDF on ${name}`;
        const [download] = await Promise.all([
          page.waitForEvent('download'),
          card.getByRole('link', {name: 'Download PDF', exact: true}).click()
        ]);
        assert.equal(download.suggestedFilename(), filename);
        assert.equal(await download.failure(), null);
        const pdf = await PDFDocument.load(await readFile(await download.path()));
        assert.equal(pdf.getTitle(), `${label} readiness report`);
        await card.getByRole('button', {name: 'Hide details', exact: true}).click();
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      console.log(`${name} ${width}×${height}: certification, global history and global 30-day reports matched saved data; details, inline PDF and PDF download passed.`);
    }
  } catch (error) {
    console.error(`Readiness check failed while ${stage} (${networkCode(error)}).`);
    throw error;
  } finally {
    if (active?.status === 'active') {
      const current = await request('attempt?id=' + active.id);
      if (current.status === 'active') {
        await request('attempt', {id: current.id, revision: current.revision, operation: 'abandon'});
      }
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

async function verifyUserManagement(browser, clerk, frontend) {
  const [learnerAccount, adminAccount] = accounts;
  const resolveFixture = async account => {
    const { data } = await clerk.users.getUserList({ emailAddress: [account.email], limit: 2 });
    assert.equal(data.length, 1);
    assert.equal(verifiedPrimaryEmail(data[0]), account.email);
    return { ...account, userId: data[0].id };
  };
  const admin = await resolveFixture(adminAccount);
  const learner = await resolveFixture(learnerAccount);
  const runId = process.env.GITHUB_RUN_ID;
  assert.match(runId, /^\d+$/);
  const label = '[TEST] User management smoke ' + runId;
  const tenant = admin.tenant;

  return verifyEntry(browser, clerk, frontend, admin, accessPaths[1], async (adminContext, adminAuth, adminPage) => {
    const verified = await verifyEntry(browser, clerk, frontend, learner, accessPaths[0], async (learnerContext, learnerAuth, learnerPage) => {
      const adminRequest = sampleRequester(adminContext, adminAuth, tenant);
      const learnerRequest = sampleRequester(learnerContext, learnerAuth, tenant);
      const learnerHomeRequest = sampleRequester(learnerContext, learnerAuth, learner.tenant);
      const directory = origin + '/t/' + tenant + '/admin/users';
      const dashboard = origin + '/t/' + tenant + '/dashboard';
      const detailsEndpoint = origin + '/api/v1/tenants/' + tenant + '/admin-users';
      const viewports = [
        {name:'Desktop', width:1180, height:734},
        {name:'iPad', width:820, height:1094},
        {name:'Phone', width:390, height:844}
      ];
      const searchUrl = 'admin-users?search=' + encodeURIComponent(learner.email);
      assert.equal((await adminRequest(searchUrl)).items.length, 0, 'Fixture already has a tenant record or invitation');
      console.log('User management smoke starting: ' + runId);
      let invitationUrl;
      const matchesInvite = async response => response.url() === detailsEndpoint && response.request().method() === 'POST';
      for (const {name,width,height} of viewports) {
        await Promise.all([adminPage.setViewportSize({width,height}),learnerPage.setViewportSize({width,height})]);
        await adminPage.goto(directory);
        await adminPage.getByLabel('Learner name').fill(label);
        await adminPage.getByLabel('Email address').fill(learner.email);
        const [response] = await Promise.all([
          adminPage.waitForResponse(matchesInvite),
          adminPage.getByRole('button',{name:'Create invitation',exact:true}).click()
        ]);
        assert.equal(response.status(),200,'Create invitation on '+name);
        const {id} = await response.json();
        assert.match(id,/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i);
        if (!invitationUrl) console.log('User management smoke invitation: ' + id);
        const link = await adminPage.getByLabel('Invitation link').inputValue();
        assert.ok(link.startsWith(origin+'/t/'+tenant+'/accept-invitation#'));
        if (invitationUrl) assert.equal(link,invitationUrl);
        invitationUrl = link;
        await learnerPage.goto(link);
        await learnerPage.getByRole('button',{name:'Accept invitation',exact:true}).waitFor();
        for (const page of [adminPage,learnerPage]) {
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),width);
        }
        console.log(name+' '+width+'×'+height+': invitation creation and acceptance screen passed.');
      }

      await learnerPage.getByRole('button',{name:'Accept invitation',exact:true}).click();
      await learnerPage.waitForURL(dashboard);
      await learnerPage.getByRole('heading',{name:'Dashboard',exact:true}).waitFor();
      const rows = (await adminRequest(searchUrl)).items;
      assert.equal(rows.length,1);
      const {id} = rows[0];
      assert.match(id,/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i);
      console.log('User management smoke learner: '+id);
      assert.equal(rows[0].status,'active');

      for (const {name,width,height} of viewports) {
        await Promise.all([adminPage.setViewportSize({width,height}),learnerPage.setViewportSize({width,height})]);
        await adminPage.goto(directory);
        const search = adminPage.getByRole('searchbox',{name:'Name, email or user ID'});
        await search.fill(learner.email);
        await adminPage.getByRole('button',{name:'Search',exact:true}).click();
        const users = adminPage.getByRole('region',{name:'Users and invitations'});
        const row = users.getByRole('row').filter({hasText:learner.email});
        const profile = row.getByRole('button',{name:/Open profile/});
        const modal = adminPage.getByRole('dialog');
        const cloud = modal.getByRole('listitem').filter({hasText:'CompTIA Cloud+'});
        const save = async () => {
          const [response] = await Promise.all([
            adminPage.waitForResponse(matchesInvite),
            modal.getByRole('button',{name:'Save changes',exact:true}).click()
          ]);
          assert.equal(response.status(),200,'Save user access on '+name);
          await modal.waitFor({state:'hidden'});
        };

        await profile.click();
        await modal.getByLabel('Tenant access').selectOption('suspended');
        await cloud.getByLabel('Block exam',{exact:true}).check();
        await save();
        await row.getByText('Suspended',{exact:true}).waitFor();
        await learnerRequest('history',undefined,403);
        await learnerHomeRequest('history');

        await profile.click();
        await modal.getByText('Access updated',{exact:true}).first().waitFor();
        await modal.getByLabel('Tenant access').selectOption('active');
        assert.equal(await cloud.getByLabel('Block exam',{exact:true}).isChecked(),true);
        await save();
        await row.getByText('Active',{exact:true}).waitFor();
        await learnerRequest('history');
        const catalog = await learnerRequest('catalog');
        assert.equal(catalog.tracks.find(track=>track.id==='comptia-cloud').exam,false);
        await learnerPage.goto(dashboard);
        await learnerPage.getByRole('heading',{name:'Dashboard',exact:true}).waitFor();
        assert.equal(await learnerPage.evaluate(()=>document.documentElement.scrollWidth),width);
        console.log(name+' '+width+'×'+height+': suspension, restoration, certification restriction, audit, and Fieldstone access passed.');
      }
    });
    assert.ok(verified,'The invited learner check failed');
  });
}


async function verifyQuestionManagement(browser, clerk, frontend) {
  const sizes = [
    { name: 'Desktop', width: 1180, height: 734 },
    { name: 'iPad', width: 820, height: 1094 },
    { name: 'Phone', width: 390, height: 844 }
  ];
  for (const account of accounts) {
    const { tenant, otherTenant } = account;
    const { data } = await clerk.users.getUserList({ emailAddress: [account.email], limit: 2 });
    assert.equal(data.length, 1, 'Expected one approved smoke fixture');
    assert.equal(verifiedPrimaryEmail(data[0]), account.email);
    const entry = { role: 'tenant admin', route: 'admin/questions', action: 'admin-questions', deniedStatus: 401 };
    const route = origin + '/t/' + tenant + '/' + entry.route;
    const endpoint = origin + '/api/v1/tenants/' + tenant + '/admin-questions';
    assert.equal((await fetch(endpoint, { redirect: 'manual' })).status, 401);
    const verified = await verifyEntry(browser, clerk, frontend, { ...account, userId: data[0].id }, entry,
      async (context, _authorization, page) => {
        await context.route(url => url.pathname.endsWith('/admin-questions'), async route => {
          if (route.request().method() !== 'GET') throw new Error('Question mutation blocked in production smoke');
          await route.continue();
        });
        const checkWidth = async name => assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name + ': horizontal overflow');
        for (const { name, width, height } of sizes) {
          const checkpoint = step => console.log(tenant+' '+name+': '+step);
          checkpoint('loading question bank');
          await page.setViewportSize({ width, height });
          const loaded = page.waitForResponse(candidate => candidate.url().startsWith(endpoint + '?') &&
            candidate.request().method() === 'GET' && !new URL(candidate.url()).searchParams.has('id'));
          await page.goto(route);
          const response = await loaded;
          assert.equal(response.status(), 200);
          assert.match(response.headers()['cache-control'] ?? '', /no-store/);
          checkpoint('question bank HTTP and cache checks passed');
          const authorization = await response.request().headerValue('authorization');
          assert.ok(authorization?.startsWith('Bearer '));
          const { items } = await response.json();
          const question = items.find(item => !item.archived && item.prompt);
          assert.ok(question?.id && question.options.length >= 2);
          const staff = await context.request.get(origin + '/api/v1/tenants/' + tenant + '/support-staff-session', {headers:{Authorization:authorization}});
          assert.equal(staff.status(), 200);
          assert.ok((await staff.json()).permissions.includes('admin.questions.manage'));
          checkpoint('question payload and admin permissions passed');
          await page.getByRole('heading', { name: 'Questions', exact: true }).waitFor();
          await page.getByRole('button', {name:'Create question'}).waitFor();
          await page.getByText(question.prompt,{exact:true}).waitFor();
          await checkWidth(name);
          checkpoint('list rendered without horizontal overflow');
          await page.getByRole('button',{name:'Menu',exact:true}).click();
          await page.getByRole('link',{name:'Questions',exact:true}).waitFor();
          await page.keyboard.press('Escape');
          await page.getByLabel('Search questions').fill(question.id);
          checkpoint('navigation and search passed; opening exact question ID');
          const row = page.locator('tbody tr').filter({has:page.getByText(question.id,{exact:true})});
          const detail = page.waitForResponse(candidate => candidate.url().startsWith(endpoint+'?') && new URL(candidate.url()).searchParams.get('id')===question.id && candidate.request().method()==='GET');
          await row.getByRole('button',{name:/Edit/}).click();
          const detailResponse = await detail;
          assert.equal(detailResponse.status(),200);
          const detailData = await detailResponse.json();
          assert.equal(detailData.item.id, question.id);
          assert.ok(Array.isArray(detailData.audit));
          await page.getByRole('heading',{name:'Edit question'}).waitFor();
          await page.getByRole('button',{name:'Save question'}).waitFor();
          await page.getByText('Loading question…',{exact:true}).waitFor({state:'hidden'});
          assert.equal(await page.getByLabel('Question text').inputValue(),question.prompt);
          assert.equal(await page.getByLabel('Option 1',{exact:true}).inputValue(),question.options[0]);
          await checkWidth(name+' edit');
          await page.getByRole('button',{name:'Cancel',exact:true}).click();
          checkpoint('edit form and audit response passed');
          await page.getByRole('button',{name:'Create question'}).click();
          await page.getByLabel('Question text').fill('Read-only smoke check; never saved');
          await page.getByLabel('Option 1',{exact:true}).fill('Unsaved test choice');
          await page.getByRole('button',{name:'Save question'}).waitFor();
          await checkWidth(name+' create');
          await page.getByRole('button',{name:'Cancel',exact:true}).click();
          checkpoint('create form passed without saving');
          await page.getByLabel('Search questions').fill('no-such-question-159-smoke');
          await page.getByText('No questions match your filters.',{exact:true}).waitFor();
          assert.equal(await checkAccess(context, otherTenant, entry.action, authorization),401);
          const foreign = await context.request.get(origin+'/api/v1/tenants/'+otherTenant+'/admin-questions?track=isc2-cc&tier=free&id='+encodeURIComponent(question.id),{headers:{Authorization:authorization}});
          assert.equal(foreign.status(),401);
          checkpoint('cross-tenant API denial passed');
          await page.goto(origin+'/t/'+otherTenant+'/'+entry.route);
          await page.getByText('Question management requires administrator access.',{exact:true}).waitFor();
          assert.equal(await page.locator('tbody tr').count(),0);
          assert.equal(await page.getByRole('button',{name:'Create question'}).count(),0);
          console.log(tenant+' '+name+' '+width+'×'+height+': signed-in question bank, search, read-only create/edit forms, responsive layout and cross-tenant API/UI denial passed.');
        }
      });
    assert.ok(verified, tenant+': Question management verification failed');
  }
  return true;
}

async function verifyCertificationManagement(browser, clerk, frontend) {
  const sizes = [
    { name: 'Desktop', width: 1180, height: 734 },
    { name: 'iPad', width: 820, height: 1094 },
    { name: 'Phone', width: 390, height: 844 }
  ];
  for (const account of accounts) {
    const { tenant, otherTenant } = account;
    const { data } = await clerk.users.getUserList({ emailAddress: [account.email], limit: 2 });
    assert.equal(data.length, 1, 'Expected one approved smoke fixture');
    assert.equal(verifiedPrimaryEmail(data[0]), account.email);
    const entry = { role: 'tenant admin', route: 'admin/certifications', action: 'admin-certifications', deniedStatus: 401 };
    const route = origin + '/t/' + tenant + '/' + entry.route;
    const endpoint = origin + '/api/v1/tenants/' + tenant + '/admin-certifications';
    assert.equal((await fetch(endpoint, { redirect: 'manual' })).status, 401);
    const verified = await verifyEntry(browser, clerk, frontend, { ...account, userId: data[0].id }, entry,
      async (context, _authorization, page) => {
        // Disallow every certification POST; production smoke must never write certification metadata.
        await context.route(url => url.pathname.endsWith('/admin-certifications'), async route => {
          if (route.request().method() !== 'GET') throw new Error('Certification mutation blocked in smoke test');
          await route.continue();
        });
        const checkWidth = async (name) => assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name + ': horizontal overflow');
        for (const { name, width, height } of sizes) {
          await page.setViewportSize({ width, height });
          const loaded = page.waitForResponse(candidate => candidate.url() === endpoint && candidate.request().method() === 'GET');
          await page.goto(route);
          const response = await loaded;
          assert.equal(response.status(), 200);
          assert.match(response.headers()['cache-control'] ?? '', /no-store/);
          const authorization = await response.request().headerValue('authorization');
          assert.ok(authorization?.startsWith('Bearer '));
          const { items } = await response.json();
          const builtin = items.find(item => item.builtin && item.questionCount > 0);
          assert.ok(builtin?.id && builtin.name);
          const staff = await context.request.get(origin + '/api/v1/tenants/' + tenant + '/support-staff-session', { headers: { Authorization: authorization } });
          const session = await staff.json();
          assert.equal(staff.status(), 200);
          assert.ok(session.signedIn && session.permissions.includes('admin.certifications.manage'));
          await page.getByRole('heading', { name: 'Certifications', exact: true }).waitFor();
          await page.getByRole('button', { name: 'New certification', exact: true }).waitFor();
          assert.equal(await page.locator('tbody tr').count(), items.length);
          await checkWidth(name);
          await page.getByRole('button', { name: 'Menu', exact: true }).click();
          await page.getByRole('link', { name: 'Certifications', exact: true }).waitFor();
          await page.keyboard.press('Escape');
          await page.getByRole('searchbox').fill(builtin.slug);
          const row = page.locator('tbody tr').filter({ hasText: builtin.slug });
          await row.getByRole('button', { name: 'Edit', exact: true }).click();
          assert.equal(await page.locator('input[name="name"]').inputValue(), builtin.name);
          assert.equal(await page.locator('input[name="slug"]').inputValue(), builtin.slug);
          assert.notEqual(await page.locator('input[name="slug"]').getAttribute('readonly'), null);
          assert.equal(await page.locator('input[name="passingScore"]').inputValue(), String(builtin.passingScore));
          await page.getByRole('button', { name: 'Save changes', exact: true }).waitFor();
          await checkWidth(name + ' edit');
          await page.getByRole('button', { name: 'Cancel', exact: true }).first().click();
          await page.getByRole('button', { name: 'New certification', exact: true }).click();
          await page.locator('input[name="name"]').fill('Read-only smoke check');
          await page.getByRole('button', { name: 'Generate', exact: true }).click();
          assert.equal(await page.locator('input[name="slug"]').inputValue(), 'read-only-smoke-check');
          await page.getByRole('button', { name: 'Create certification', exact: true }).waitFor();
          await checkWidth(name + ' create');
          await page.getByRole('button', { name: 'Cancel', exact: true }).first().click();
          await page.getByRole('searchbox').fill('no-such-certification-162-smoke');
          await page.getByText('No certifications match your search.', { exact: true }).waitFor();
          await page.getByRole('searchbox').fill('');
          assert.equal(await checkAccess(context, otherTenant, entry.action, authorization), 401);
          await page.goto(origin + '/t/' + otherTenant + '/' + entry.route);
          await page.getByText(/Staff sign-in is required|Admin access is required/).waitFor();
          assert.equal(await page.locator('tbody tr').count(), 0);
          assert.equal(await page.getByRole('button', { name: 'New certification', exact: true }).count(), 0);
          console.log(tenant + ' ' + name + ' ' + width + '×' + height + ': catalog, search, create/edit forms without saving, layout and cross-tenant denial passed.');
        }
      });
    assert.ok(verified, tenant + ': certification management verification failed');
  }
  return true;
}

async function verifyPermissionManagement(browser, clerk, frontend) {
  const sizes = [
    { name: 'Desktop', width: 1180, height: 734 },
    { name: 'iPad', width: 820, height: 1094 },
    { name: 'Phone', width: 390, height: 844 }
  ];
  const expected = permissionCatalog(true);
  for (const account of accounts) {
    const { tenant, otherTenant } = account;
    const { data } = await clerk.users.getUserList({ emailAddress: [account.email], limit: 2 });
    assert.equal(data.length, 1, 'Expected one approved smoke fixture');
    assert.equal(verifiedPrimaryEmail(data[0]), account.email);
    const entry = { role: 'tenant admin', route: 'admin/permissions', action: 'admin-permissions', deniedStatus: 403 };
    const route = origin + '/t/' + tenant + '/' + entry.route;
    const endpoint = origin + '/api/v1/tenants/' + tenant + '/admin-permissions';
    const anonymous = await fetch(endpoint, { redirect: 'manual' });
    assert.equal(anonymous.status, 403, 'Anonymous permission access denied');
    const verified = await verifyEntry(browser, clerk, frontend, { ...account, userId: data[0].id }, entry,
      async (context, _authorization, page) => {
        for (const { name, width, height } of sizes) {
          await page.setViewportSize({ width, height });
          const loaded = page.waitForResponse(candidate => candidate.url() === endpoint &&
            candidate.request().method() === 'GET');
          await page.goto(route);
          const response = await loaded;
          assert.equal(response.status(), 200);
          assert.match(response.headers()['cache-control'] ?? '', /no-store/);
          assert.deepEqual(await response.json(), expected, name + ': permission catalog differs from production policy');
          const authorization = await response.request().headerValue('authorization');
          assert.ok(authorization?.startsWith('Bearer '));
          await page.getByRole('heading', { name: 'Permission management', exact: true }).waitFor();
          const count = expected.permissions.length;
          const results = page.getByText(count + ' of ' + count + ' permissions', { exact: true });
          await results.waitFor();
          assert.equal(await page.locator('tbody tr').count(), count);
          await page.getByRole('button', { name: 'Menu', exact: true }).click();
          await page.getByRole('link', { name: 'Permission management', exact: true }).waitFor();
          await page.getByRole('link', { name: 'Role management', exact: true }).waitFor();
          await page.keyboard.press('Escape');
          await page.getByLabel('Search permissions').fill('admin.roles.manage');
          await page.getByText('1 of ' + count + ' permissions', { exact: true }).waitFor();
          await page.locator('tbody').getByText('Manage roles', { exact: true }).waitFor();
          await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
          await page.getByLabel('Role', { exact: true }).selectOption('support');
          const supportCount = expected.permissions.filter(permission => permission.roles.includes('support')).length;
          await page.getByText(supportCount + ' of ' + count + ' permissions', { exact: true }).waitFor();
          assert.equal(supportCount, 2, 'Production support policy must exclude feedback.review');
          assert.equal(await page.locator('tbody').getByText('feedback.review', { exact: true }).count(), 0);
          await page.getByLabel('Search permissions').fill('no-such-permission');
          await page.getByText('No permissions match your filters.', { exact: true }).waitFor();
          await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
          await results.waitFor();
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
            name + ': permission management overflows the viewport');
          assert.equal(await checkAccess(context, otherTenant, 'admin-permissions', authorization), 403,
            name + ': cross-tenant permission catalog must be denied');
          await page.goto(origin + '/t/' + otherTenant + '/' + entry.route);
          await page.getByText(/Administrator sign-in required|You do not have permission to view this tenant’s permission catalog/).waitFor();
          assert.equal(await page.locator('tbody tr').count(), 0, 'Foreign catalog must not render');
          console.log(tenant + ' ' + name + ' ' + width + '×' + height +
            ': signed-in permission catalog, search, role filters, responsive layout, and cross-tenant API/UI denial verified.');
        }
      });
    assert.ok(verified, tenant + ': permission management verification failed');
  }
  return true;
}

async function verifyRoleManagement(browser, clerk, frontend, mode) {
  const sizes = [
    { name: 'Desktop', width: 1180, height: 734 },
    { name: 'iPad', width: 820, height: 1094 },
    { name: 'Phone', width: 390, height: 844 }
  ];
  for (const account of accounts) {
    const { data } = await clerk.users.getUserList({ emailAddress: [account.email], limit: 2 });
    assert.equal(data.length, 1, 'Expected exactly one existing Clerk smoke fixture');
    assert.equal(verifiedPrimaryEmail(data[0]), account.email);
    if (mode === 'identify_fixture') {
      console.log(account.tenant + ' fixture SHA-256: ' + createHash('sha256').update(data[0].id).digest('hex'));
      continue;
    }
    const { tenant, otherTenant } = account;
    const other = accounts.find(item => item.tenant === otherTenant);
    const entry = { role: 'tenant admin', route: 'admin/roles', action: 'admin-roles', deniedStatus: 403 };
    const route = origin + '/t/' + tenant + '/' + entry.route;
    const endpoint = origin + '/api/v1/tenants/' + tenant + '/admin-roles';
    const verified = await verifyEntry(browser, clerk, frontend, { ...account, userId: data[0].id }, entry,
      async (context, authorization, page) => {
        const request = sampleRequester(context, authorization, tenant);
        const own = await request('admin-roles?search=' + encodeURIComponent(account.email));
        assert.equal(own.items.length, 1, 'Expected the enrolled test fixture');
        assert.equal(own.items[0].role, 'administrator');
        assert.ok(own.catalog.find(role => role.id === 'administrator').permissions.includes('admin.roles.manage'));
        assert.ok(Array.isArray(own.audit));
        const foreign = await request('admin-roles?search=' + encodeURIComponent(other.email));
        assert.equal(foreign.items.length, 0, 'Foreign fixture must not be found');
        const licenses = await request('tenant-licenses');
        assert.ok((licenses.configured === false && licenses.canPurchase === undefined) || licenses.canPurchase === false,
          'Tenant checkout must remain unavailable');
        for (const { name, width, height } of sizes) {
          await page.setViewportSize({ width, height });
          await page.goto(route);
          await page.getByRole('heading', { name: 'Role catalog' }).waitFor();
          await page.getByRole('heading', { name: 'Role change history' }).waitFor();
          const search = async email => {
            await page.getByRole('searchbox', { name: 'Find a user by name, email or ID' }).fill(email);
            const response = page.waitForResponse(candidate => candidate.url().startsWith(endpoint + '?') &&
              new URL(candidate.url()).searchParams.get('search') === email);
            await page.getByRole('button', { name: 'Search', exact: true }).click();
            assert.equal((await response).status(), 200);
          };
          await search(other.email);
          await page.getByText('No matching users on this page.', { exact: true }).waitFor();
          await search(account.email);
          const row = page.locator('.assignment-row').filter({ hasText: account.email });
          await row.getByText('Tenant administrator', { exact: true }).waitFor();
          await row.getByRole('button').click();
          const dialog = page.getByRole('dialog');
          await dialog.waitFor();
          assert.ok(await dialog.evaluate(element => {
            const bounds = element.getBoundingClientRect();
            return bounds.left >= -1 && bounds.right <= innerWidth + 1 && bounds.top >= -1 && bounds.bottom <= innerHeight + 1;
          }), name + ': role dialog exceeds the viewport');
          await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
            name + ': role management page exceeds the viewport');
          console.log(tenant + ' ' + name + ': role catalog, scoped search, audit history, read-only dialog and responsive layout verified.');
        }
      });
    assert.ok(verified, tenant + ': role management verification failed');
  }
  return true;
}

async function verifyTenantLicenses(browser, clerk, frontend, mode) {
  const account = accounts.find(entry => entry.tenant === 'basic-lab');
  assert.ok(account, 'Northline fixture is missing');
  const { data } = await clerk.users.getUserList({ emailAddress: [account.email], limit: 2 });
  assert.equal(data.length, 1, 'Expected exactly one Northline Clerk fixture');
  assert.equal(verifiedPrimaryEmail(data[0]), account.email);
  const userId = data[0].id;
  if (mode === 'identify_fixture') {
    console.log('Northline fixture SHA-256: ' + createHash('sha256').update(userId).digest('hex'));
    return true;
  }

  const entry = { role: 'tenant admin', route: 'admin/licenses', action: 'tenant-licenses' };
  const route = origin + '/t/' + account.tenant + '/' + entry.route;
  const sizes = [
    { name: 'Desktop', width: 1180, height: 734 },
    { name: 'iPad', width: 820, height: 1094 },
    { name: 'Phone', width: 390, height: 844 }
  ];
  const verified = await verifyEntry(browser, clerk, frontend, { ...account, userId }, entry,
    async (_context, _authorization, page) => {
      const endpoint = origin + '/api/v1/tenants/' + account.tenant + '/tenant-licenses';
      for (const { name, width, height } of sizes) {
        await page.setViewportSize({ width, height });
        const response = page.waitForResponse(candidate => candidate.url() === endpoint &&
          candidate.request().method() === 'GET');
        await page.goto(route);
        const plan = await response;
        assert.equal(plan.status(), 200, name + ': Tenant licenses API');
        const { configured, canPurchase } = await plan.json();
        assert.ok((configured === false && canPurchase === undefined) || canPurchase === false,
          name + ': expected an unavailable tenant checkout');
        await page.getByRole('heading', { name: 'Tenant licenses', exact: true }).waitFor();
        await page.getByText(/^(Tenant licensing is unavailable|New purchases are unavailable)\.$/).waitFor();
        assert.equal(await page.getByRole('button', { name: /Continue to Stripe|Update seat quantity/ }).count(), 0);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
          name + ': page overflows the viewport');
        console.log(name + ': authenticated Tenant licenses page loaded and checkout was unavailable.');
      }
    });
  assert.ok(verified, 'Tenant licenses verification failed');
  return true;
}

async function verifyUserActivity(browser, clerk, frontend) {
  const account = accounts.find(({ tenant }) => tenant === 'basic-lab');
  const { data } = await clerk.users.getUserList({ emailAddress: [account.email], limit: 2 });
  assert.equal(data.length, 1, 'Expected exactly one Northline smoke fixture');
  assert.equal(verifiedPrimaryEmail(data[0]), account.email);
  const { tenant, otherTenant } = account;
  const directory = origin + '/t/' + tenant + '/admin/users';
  const viewports = [
    { name: 'Desktop', width: 1180, height: 734 },
    { name: 'iPad', width: 820, height: 1094 },
    { name: 'Phone', width: 390, height: 844 }
  ];
  const entry = { role: 'tenant admin', route: 'admin/users', action: 'admin-users', deniedStatus: 401 };
  const verified = await verifyEntry(browser, clerk, frontend, { ...account, userId: data[0].id }, entry,
    async (context, authorization, page) => {
      const request = sampleRequester(context, authorization, tenant);
      const { items } = await request('admin-users');
      const target = items.find(user => user.enrolled && user.email !== account.email);
      assert.ok(target && items.some(user => user.email === account.email),
        'Expected the smoke account and a separate enrolled account in Northline');
      const activity = 'user-activity?id=' + encodeURIComponent(target.id);
      const ownReport = await request(activity);
      assert.ok(ownReport.user.id === target.id, 'Report returned the wrong learner');
      assert.ok(Array.isArray(ownReport.attempts) && Array.isArray(ownReport.sessions?.rows),
        'Production attempt and session records must be available');
      for (const { name, width, height } of viewports) {
        await page.setViewportSize({ width, height });
        await page.goto(directory);
        await page.getByRole('searchbox', { name: 'Name, email or user ID' }).fill(target.id);
        const searchResponse = page.waitForResponse(response => {
          const url = new URL(response.url());
          return url.pathname.endsWith('/admin-users') && url.searchParams.get('search') === target.id;
        });
        await page.getByRole('button', { name: 'Search', exact: true }).click();
        assert.equal((await searchResponse).status(), 200);
        const profileName = 'Open profile for ' + (target.name || target.email || target.id);
        await page.getByRole('button', { name: profileName, exact: true }).click();
        await page.getByRole('link', { name: 'View user activity report' }).click();
        await page.getByRole('heading', { name: 'User activity report' }).waitFor();
        await page.getByRole('heading', { name: 'Account', exact: true }).waitFor();
        for (const [tab, heading] of [
          ['Question Activity', 'Question summary'], ['Login & Sessions', 'Login and session history'],
          ['Timeline', 'Chronological activity timeline'], ['Exam Activity', 'Exam attempts']
        ]) {
          await page.getByRole('button', { name: tab, exact: true }).click();
          await page.getByRole('heading', { name: heading, exact: true }).waitFor();
        }
        const filteredResponse = page.waitForResponse(response => {
          const url = new URL(response.url());
          return url.pathname.endsWith('/user-activity') && url.searchParams.get('to') === '2000-12-31';
        });
        await page.getByLabel('Through date (UTC)').fill('2000-12-31');
        await page.getByRole('button', { name: 'Apply filters' }).click();
        const response = await filteredResponse;
        assert.equal(response.status(), 200);
        assert.equal((await response.json()).attempts.length, 0, 'Date filter retained excluded exams');
        const emptyMessage = 'No records match these filters.';
        await page.getByText(emptyMessage, { exact: true }).waitFor();
        for (const format of ['CSV', 'PDF']) {
          const [download] = await Promise.all([
            page.waitForEvent('download'), page.getByRole('button', { name: 'Export ' + format }).click()
          ]);
          const bytes = await readFile(await download.path());
          if (format === 'CSV') {
            const lines = bytes.toString('utf8').replace(/^\uFEFF/, '').trim().split('\r\n');
            assert.equal(lines[0], '"Exam attempts"');
            assert.equal(lines.length, 2, 'Filtered CSV included excluded exam rows');
          } else {
            const pdf = await PDFDocument.load(bytes);
            assert.equal(pdf.getTitle(), 'User activity report - Exam Activity');
            const contents = pdf.context.enumerateIndirectObjects()
              .flatMap(([, object]) => object instanceof PDFRawStream && object.dict.get(PDFName.of('Filter'))?.toString() === '/FlateDecode'
                ? [Buffer.from(decodePDFRawStream(object).decode()).toString('ascii')] : []);
            const emptyText = Buffer.from(emptyMessage).toString('hex').toUpperCase();
            assert.ok(contents.some(content => content.includes('<' + emptyText + '>')),
              'Filtered PDF did not show the report empty state');
          }
          await download.delete();
        }
        assert.equal(await checkAccess(context, otherTenant, activity, authorization), 403,
          name + ': other-tenant report request was allowed');
        await page.goto(origin + '/t/' + otherTenant + '/admin/users/' + target.id + '/activity');
        await page.getByRole('alert').first().waitFor();
        assert.equal(await page.getByRole('button', { name: /^Export (CSV|PDF)$/ }).count(), 0,
          name + ': other-tenant page exposed exports');
        console.log(name + ': learner activity, filtered CSV and PDF, and cross-tenant denial verified.');
      }
    });
  assert.ok(verified, 'Activity report verification failed');
  return true;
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
    const scoredProgress = process.env.EXAM_RUN_SCORED_PROGRESS === 'true';
    const tenantLicenses = process.env.EXAM_RUN_TENANT_LICENSES;
    const runTenantLicenses = ['identify_fixture', 'verify'].includes(tenantLicenses);
    const questions = process.env.EXAM_RUN_QUESTION_MANAGEMENT === 'true';
    const certifications = process.env.EXAM_RUN_CERTIFICATION_MANAGEMENT === 'true';
    const permissions = process.env.EXAM_RUN_PERMISSION_MANAGEMENT === 'true';
    const roleManagement = process.env.EXAM_RUN_ROLE_MANAGEMENT;
    const runRoleManagement = ['identify_fixture', 'verify'].includes(roleManagement);
    const userActivity = process.env.EXAM_RUN_USER_ACTIVITY === 'true';
    const userManagement = process.env.EXAM_RUN_USER_MANAGEMENT === 'true';
    const readinessReports = process.env.EXAM_RUN_READINESS_REPORTS === 'true';
    const publicCheckout = process.env.EXAM_RUN_PUBLIC_CHECKOUT === 'true';
    const customerPortal = process.env.EXAM_RUN_CUSTOMER_PORTAL === 'true';
    const rollout = process.env.EXAM_RUN_SUBSCRIBER_ROLLOUT === 'true';
    if ([bankCanary, samples, resume, scoredProgress, readinessReports, userActivity, userManagement, runTenantLicenses, runRoleManagement, permissions, certifications, questions, publicCheckout, customerPortal, rollout, live, process.env.EXAM_RUN_SUPPORT_CANARY === 'true'].filter(Boolean).length > 1) {
      throw new Error('Select only one production smoke test mode.');
    }
    if (questions) return await verifyQuestionManagement(browser, clerk, frontend);
    if (certifications) return await verifyCertificationManagement(browser, clerk, frontend);
    if (permissions) return await verifyPermissionManagement(browser, clerk, frontend);
    if (runRoleManagement) return await verifyRoleManagement(browser, clerk, frontend, roleManagement);
    if (runTenantLicenses) return await verifyTenantLicenses(browser, clerk, frontend, tenantLicenses);
    if (userActivity) return await verifyUserActivity(browser, clerk, frontend);
    if (userManagement) return await verifyUserManagement(browser, clerk, frontend);
    if (live || process.env.EXAM_RUN_SUPPORT_CANARY === 'true') {
      return await verifySupportMail(browser, clerk, frontend, live);
    }
    let passed = true;
    const fixtureAccounts = readinessReports ? accounts.filter(account => account.tenant === 'basic-lab')
      : (resume || scoredProgress) ? accounts.slice(0, 1) : accounts;
    for (const account of fixtureAccounts) {
      const { data } = await clerk.users.getUserList({ emailAddress: [account.email], limit: 2 });
      if (data.length !== 1 || !data[0].emailAddresses.some(address => address.emailAddress === account.email)) {
        console.error(`${account.tenant}: existing Clerk smoke account was not found.`);
        passed = false;
        continue;
      }
      const learnerOnly = resume || scoredProgress || readinessReports || samples || publicCheckout || customerPortal || bankCanary || rollout;
      const learnerEntry = publicCheckout || customerPortal ? { ...accessPaths[0], route: 'billing' } : accessPaths[0];
      for (const entry of learnerOnly ? [learnerEntry] : accessPaths) {
        const exercise = learnerOnly ? async (context, auth, page) => {
          if (resume) return verifyExamResume(context, auth, page, account.tenant);
          if (scoredProgress) return verifyScoredProgress(context, auth, page, account.tenant);
          if (readinessReports) return verifyReadinessReports(context, auth, page, account.tenant);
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
        } : entry.role === 'learner'
          ? (_context, _authorization, page) => verifyDashboardNavigation(page, account.tenant)
          : undefined;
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
