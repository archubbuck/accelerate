import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import ts from 'typescript';
const source = await readFile(new URL('../src/navigation-registry.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {compilerOptions:{module: ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {navigationRegistry,permittedNavigation,filterNavigation} = await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'));
const paths = groups => groups.flatMap(g => g.items.map(i => i.path));
const catalog = (signedIn,billingAvailable,staffPermissions=[]) => ({signedIn,billingAvailable,staffPermissions});
const permissions = ['admin.dashboard.read','admin.questions.manage','admin.users.read','admin.roles.manage','admin.users.manage','admin.certifications.read','support.read','feedback.review'];
test('the 19 distinct primary destinations are grouped without duplicates',()=> {
  assert.equal(paths(navigationRegistry).length,19);
  assert.equal(new Set(paths(navigationRegistry)).size,19);
  assert.equal(paths(permittedNavigation(catalog(true,true,permissions))).length,19);
});
test('anonymous or missing catalog has no navigation',()=> {
  assert.deepEqual(permittedNavigation(null),[]);
  assert.deepEqual(permittedNavigation(catalog(false,true)),[]);
});
test('learner and billing predicates are unchanged',()=> {
  assert.deepEqual(paths(permittedNavigation(catalog(true,false))),['dashboard','practice','exam-history','readiness','support','feedback','profile']);
  assert.ok(paths(permittedNavigation(catalog(true,true))).includes('billing'));
  assert.ok(!paths(permittedNavigation(catalog(false,true,['support.read']))).includes('billing'));
});
test('staff gets each destination only with its existing permission predicate',()=> {
  for(const permission of permissions) {
    const allowed=paths(permittedNavigation(catalog(false,false,[permission])));
    assert.deepEqual(allowed,[...navigationRegistry.flatMap(g=>g.items.filter(i=>i.permission===permission).map(i=>i.path)),'profile']);
  }
  assert.deepEqual(paths(permittedNavigation(catalog(false,false,['support.read']))),['support-queue','profile']);
});
test('search never introduces unauthorized links, and clearing tenant state removes all links',()=>{
  const nav=permittedNavigation(catalog(true,false));
  assert.deepEqual(filterNavigation(nav,'permission'),[]);
  assert.deepEqual(paths(filterNavigation(nav,'exam history')),['exam-history']);
  assert.deepEqual(filterNavigation(permittedNavigation(null),'dashboard'),[]);
});
