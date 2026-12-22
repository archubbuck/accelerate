import { test } from 'node:test';
import assert from 'node:assert/strict';
import { certificationDefaults, validateCertification, managementList, manageCertification } from '../server/certification-management.mjs';
import { catalogFor, policyFor, tenants, trackPolicy } from '../server/catalog.mjs';

const body = { ...certificationDefaults('comptia-cloud'), operation: 'create', slug: 'new-draft' };
test('validates metadata, numeric limits and objective visibility', () => {
  assert.equal(validateCertification(body).passingScore, 70);
  for (const change of [{passingScore:700}, {examMinutes:0}, {difficulty:'Expert'}, {objectivesUrl:'javascript:alert(1)'}, {showObjectives:true}]) {
    assert.throws(() => validateCertification({...body, ...change}), {status:400});
  }
});
test('management list derives counts and tenant-stable identifiers without publishing draft tracks', () => {
  const draft = {...body, id:'test-id'};
  const items = managementList({'new-draft':draft}, false, 'trial-lab');
  assert.equal(items.find(item => item.slug === 'new-draft').questionCount, 0);
  const first = items.find(item => item.slug === 'comptia-cloud');
  assert.ok(first.questionCount >= 5);
  assert.equal(first.id, managementList({}, false, 'trial-lab').find(item => item.slug === first.slug).id);
  assert.notEqual(first.id, managementList({}, false, 'basic-lab').find(item => item.slug === first.slug).id);
  const policy = {...policyFor(tenants['trial-lab']), certifications: {'new-draft':draft}};
  assert.equal(trackPolicy(policy, 'new-draft'), null);
  assert.ok(!catalogFor(policy).some(item => item.id === 'new-draft'));
});
test('tenant overrides preserve entitlement and caps and only expose enabled objectives', () => {
  const policy = policyFor(tenants['trial-lab']);
  const settings = {...body, name:'Edited', examMinutes:3, objectives:'a\nb', objectivesUrl:'https://example.com'};
  const modified = {...policy, certifications:{'comptia-cloud':settings}};
  const track = catalogFor(modified).find(item => item.id === 'comptia-cloud');
  assert.equal(track.name, 'Edited');
  assert.equal(track.examMinutes, 3);
  assert.equal(track.subscription.locked, true);
  assert.equal(track.objectives, undefined);
  settings.showObjectives = true;
  assert.equal(catalogFor(modified).find(item => item.id === 'comptia-cloud').objectives, 'a\nb');
  settings.examMinutes = 600;
  assert.equal(trackPolicy(modified, 'comptia-cloud').examMinutes, 10);
  assert.notEqual(catalogFor(policy).find(item => item.id === 'comptia-cloud').name, 'Edited');
});
test('rejects duplicate built-ins and destructive changes to built-in bank tracks', async () => {
  const client = { query: async () => ({rows:[]}) };
  await assert.rejects(manageCertification(client, 'trial-lab', {...body, slug:'comptia-cloud'}), {status:409});
  await assert.rejects(manageCertification(client, 'trial-lab', {operation:'archive', slug:'comptia-cloud'}), {status:409});
});
