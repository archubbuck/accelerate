// Local built-app interaction check. API responses are mocked; not a live database verification.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
const root = resolve('dist/simulator/browser');
const server = createServer(async (req,res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  const file = path.startsWith('/t/') ? 'index.html' : path.slice(1);
  try {
    const data = await readFile(resolve(root,file));
    const mime = { '.js':'text/javascript', '.css':'text/css', '.html':'text/html' }[extname(file)];
    if (mime) res.setHeader('content-type',mime);
    res.end(data);
  } catch { res.statusCode=404; res.end(); }
});
await new Promise(r => server.listen(0,'127.0.0.1',r));
const origin = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({ executablePath:process.env.CHROMIUM_PATH, args:['--no-sandbox'] });
try {
  for (const [width,height] of [[1180,734],[820,1094],[390,844]]) {
    const page = await browser.newPage({ viewport:{width,height} });
    const permission = ['admin.dashboard.read','admin.questions.manage'];
    let items = [{ id:'demo-1', revision:0, archived:false, domain:'Network Security', difficulty:'medium', prompt:'Example original practice question', options:['First','Second','Third','Fourth'], correct:0 }];
    const tracks = [{ id:'isc2-cc', name:'ISC2 Certified in Cybersecurity', subscription:false }];
    await page.route('**/api/**', async route => {
      const url = new URL(route.request().url()), action = url.pathname.split('/').at(-1);
      let json = {};
      if (action === 'catalog') json = { name:'Fieldstone Training', grants:['Trial'], tracks, signedIn:false, adminWorkspace:true, staffPermissions:permission };
      if (action === 'support-staff-session') json = { signedIn:true, permissions:permission };
      if (action === 'admin-tenants') json = { tenants:[] };
      if (action === 'admin-questions') {
        if (route.request().method() === 'POST') {
          const body = route.request().postDataJSON();
          if (body.operation === 'create') items.push({...body,id:'custom-1',revision:1});
          else items=items.map(q=>q.id===body.id ? {...q,...body,archived:body.operation==='archive',revision:q.revision+1}:q);
          json={item:items.at(-1)};
        } else if (url.searchParams.has('id')) json={item:items.find(q=>q.id===url.searchParams.get('id')),audit:[]};
        else json={items,tracks,domains:['Network Security']};
      }
      await route.fulfill({json});
    });
    await page.goto(origin+'/t/trial-lab/admin/questions');
    await page.getByRole('heading',{name:'Questions',exact:true}).waitFor();
    await page.getByText('Example original practice question',{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    await page.getByRole('button',{name:'Create question'}).click();
    await page.getByLabel('Question text').fill('An original UI test question');
    for(let i=1;i<=4;i++) await page.getByLabel('Option '+i,{exact:true}).fill('Answer '+i);
    await page.getByLabel('Mark option 1 correct').check();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    await page.getByRole('button',{name:'Save question'}).click();
    await page.getByText('An original UI test question',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Edit custom-1'}).click();
    await page.getByLabel('Question text').fill('Updated UI test question');
    await page.getByRole('button',{name:'Save question'}).click();
    await page.getByText('Updated UI test question',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Edit custom-1'}).click();
    await page.getByRole('button',{name:'Archive question'}).click();
    await page.getByText('Question archived.',{exact:true}).waitFor();
    await page.getByLabel('Status',{exact:true}).selectOption('archived');
    await page.getByText('Updated UI test question',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Edit custom-1'}).click();
    await page.getByRole('button',{name:'Restore question'}).click();
    await page.getByText('Question restored.',{exact:true}).waitFor();
    console.log(width+'×'+height+': list, create, edit, archive, restore, and overflow checks passed (mock API).');
    await page.close();
  }
} finally { await browser.close(); server.close(); }
