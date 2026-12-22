// Built-app interaction tests with synthetic API fixtures; no live database or Clerk sign-in.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
const root = resolve('dist/simulator/browser');
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  const file = path.startsWith('/t/') ? 'index.html' : path.slice(1);
  try {
    const data = await readFile(resolve(root, file));
    const mime = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' }[extname(file)];
    if (mime) res.setHeader('content-type', mime);
    res.end(data);
  } catch { res.statusCode = 404; res.end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const origin = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
const tenants = ['trial-lab', 'basic-lab'];
const permission = ['admin.dashboard.read', 'admin.users.read'];
const sample = (tenant, n) => ({
  id: tenant + '-user-' + n, name: tenant + ' Learner ' + n, email: tenant + n + '@example.test',
  status: 'active', role: 'learner', joinedAt: '2026-01-01T00:00:00Z'
});
const report = (user, filtered) => ({
  user, access: { accessThrough: null }, profile: null, grants: ['Trial'], certifications: [],
  paidThrough: null, tenantPaidThrough: null, sessions: null, audit: [], truncated: false,
  attempts: filtered ? [] : [{ id: 'attempt-1', number: 1, certification: 'Practice certification',
    status: 'submitted', startedAt: '2026-02-01T00:00:00Z', finishedAt: '2026-02-01T00:01:00Z', seconds: 60,
    correct: 1, questions: [{ id: 'question-1', domain: 'Sample', objective: null, difficulty: null, outcome: 'correct', milliseconds: 9000 }] }]
});
try {
  for (const tenant of tenants) {
    const foreign = tenants.find(t => t !== tenant);
    for (const [width, height] of [[1180,734],[820,1094],[390,844]]) {
      const page = await browser.newPage({ viewport: { width, height } });
      let permitted = true;
      const first = sample(tenant, 1), second = sample(tenant, 2);
      await page.route('**/api/**', async route => {
        const url = new URL(route.request().url()), action = url.pathname.split('/').at(-1);
        const own = url.pathname.includes('/tenants/' + tenant + '/');
        const access = permitted && own;
        let json = {}, status = 200;
        if (action === 'catalog') json = { name: own ? tenant : foreign, grants: ['Trial'], tracks: [],
          signedIn: false, adminWorkspace: access, staffPermissions: access ? permission : [] };
        if (action === 'support-staff-session') json = { signedIn: own, permissions: access ? permission : ['support.read'] };
        if (action === 'admin-tenants') json = [];
        if (action === 'user-activity') {
          assert.equal(route.request().method(), 'GET');
          const id = url.searchParams.get('id');
          const term = url.searchParams.get('search');
          if (!access) { status = 403; json = { error: 'Access denied' }; }
          else if (id) {
            const user = [first, second].find(u => u.id === id);
            if (!user) { status = 404; json = { error: 'User unavailable.' }; }
            else json = report(user, url.searchParams.has('to'));
          } else if (term === 'nobody') json = { items: [], before: null };
          else if (term === 'Learner') json = url.searchParams.has('before')
            ? { items: [second], before: null } : { items: [first], before: 'next' };
          else json = { items: [first, second].filter(u => Object.values(u).includes(term)), before: null };
        }
        await route.fulfill({ json, status });
      });
      const base = origin + '/t/' + tenant + '/admin/user-activity';
      await page.goto(base);
      const search = page.getByRole('searchbox', { name: 'Name, email or user ID' });
      await search.waitFor();
      await page.getByRole('button', { name: 'Menu', exact: true }).click();
      await page.getByRole('link', { name: 'User activity', exact: true }).waitFor();
      await page.getByRole('button', { name: 'Menu', exact: true }).click();
      assert.equal(await page.getByRole('button', { name: 'Export CSV' }).count(), 0);
      for (const term of ['nobody', first.email, first.id, 'Learner']) {
        await search.fill(term);
        await page.getByRole('button', { name: 'Search', exact: true }).click();
        if (term === 'nobody') await page.getByText('No matching users in this tenant.', { exact: true }).waitFor();
        else await page.getByRole('link', { name: 'Select ' + first.name }).waitFor();
      }
      await page.getByRole('button', { name: 'Load more users' }).click();
      await page.getByRole('link', { name: 'Select ' + second.name }).waitFor();
      await page.getByRole('link', { name: 'Select ' + first.name }).click();
      await page.getByRole('heading', { name: 'Account', exact: true }).waitFor();
      for (const [tab, heading] of [['Exam Activity', 'Exam attempts'], ['Question Activity','Question summary'],
        ['Login & Sessions','Login and session history'], ['Timeline','Chronological activity timeline']]) {
        await page.getByRole('button', { name: tab, exact: true }).click();
        await page.getByRole('heading', { name: heading, exact: true }).waitFor();
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      }
      await page.getByRole('button', { name: 'Exam Activity', exact: true }).click();
      await page.getByLabel('Through date (UTC)').fill('2000-12-31');
      await page.getByRole('button', { name: 'Apply filters' }).click();
      await page.getByText('No records match these filters.', { exact: true }).waitFor();
      for (const format of ['CSV', 'PDF']) {
        const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export ' + format }).click()]);
        assert.equal(download.suggestedFilename(), 'user-activity-' + first.id + '.' + format.toLowerCase());
        const bytes = await readFile(await download.path());
        assert.ok(bytes.length > 0);
        if (format === 'CSV') assert.ok(!bytes.toString().includes('Practice certification'));
        await download.delete();
      }
      await page.getByRole('link', { name: 'Select ' + second.name }).click();
      await page.getByRole('heading', { name: 'Account', exact: true }).waitFor();
      assert.equal(await page.getByLabel('Through date (UTC)').inputValue(), '');
      await page.goto(base + '?user=' + sample(foreign, 1).id);
      await page.getByText('User unavailable.', { exact: true }).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Export CSV' }).count(), 0);
      await page.goto(origin + '/t/' + foreign + '/admin/user-activity');
      await page.getByRole('alert').waitFor();
      assert.equal(await search.count(), 0);
      permitted = false;
      await page.goto(base + '?user=' + first.id);
      await page.getByRole('alert').waitFor();
      assert.equal(await search.count(), 0);
      await page.close();
      console.log(tenant + ' ' + width + '×' + height + ': search, pagination, selection, tabs, filtered exports, denied UI and overflow passed (mock API).');
    }
  }
} finally { await browser.close(); server.close(); }
