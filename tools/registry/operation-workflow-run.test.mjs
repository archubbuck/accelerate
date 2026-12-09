import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const cli = fileURLToPath(new URL('../operations/cli.mjs', import.meta.url));
const builtins = new URL('../operations/builtins.mjs', import.meta.url).href;
const runner = new URL('../operations/workflow-run.mjs', import.meta.url).href;

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'accelerator-run-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'src'));
  await writeFile(join(root, 'src', 'component.ts'), 'export {};');
  await writeFile(join(root, 'package.json'), '{"name":"fixture"}');
  const file = join(root, 'workflow.yaml');
  const workflow = await readFile(new URL('../../.accelerator/workflows/workbranch-component.yaml', import.meta.url), 'utf8');
  await writeFile(file, workflow.replace(/watch:\n(?:  - [^\n]+\n)+/, 'watch: [src/component.ts]\n')
    .replace('src/work-item-types.component.ts', 'src/component.ts'));
  const invoke = async (...args) => {
    try {
      return JSON.parse((await exec(process.execPath, [cli, 'workflow', ...args, '--root', root])).stdout);
    } catch (error) {
      if (error.code !== 1 || !error.stdout) throw error;
      return JSON.parse(error.stdout);
    }
  };
  return { root, file, invoke };
}

test('run, resume and evidence preserve attempts and refresh changed inputs', async t => {
  const { root, file, invoke } = await fixture(t);
  const started = await invoke('run', file);
  assert.equal(started.status, 'success');
  const { id } = started.data;
  assert.deepEqual(started.data.steps.map(step => step.attempt), [1, 1, 1]);
  assert.equal((await invoke('inspect', id)).data.state, 'complete');
  assert.equal((await invoke('evidence', id, 'confirm-component')).data[0].output.file, 'src/component.ts');
  const reused = await invoke('resume', id, file);
  assert.deepEqual(reused.data.reused, ['inspect-project', 'discover-source', 'confirm-component']);

  await writeFile(join(root, 'src', 'component.ts'), 'export const changed = true;');
  const refreshed = await invoke('resume', id, file);
  assert.equal(refreshed.status, 'success');
  assert.deepEqual(refreshed.data.reused, []);
  assert.deepEqual(refreshed.data.steps.map(step => step.attempt), [2, 2, 2]);
  const records = (await invoke('evidence', id, 'confirm-component')).data;
  assert.equal(records.length, 2);
  assert.notEqual(records[0].inputSha256, records[1].inputSha256);

  await writeFile(file, await readFile(file, 'utf8') + '# Different workflow digest\n');
  assert.equal((await invoke('resume', id, file)).diagnostics[0].code, 'WORKFLOW_CHANGED');

  const attempt = join(root, '.accelerator', 'runs', id, 'confirm-component--2.json');
  await writeFile(attempt, JSON.stringify({ ...records[1], output: { file: 'tampered' } }));
  assert.equal((await invoke('inspect', id)).diagnostics[0].code, 'INVALID_EVIDENCE');
});

test('resume reclaims a killed process lock and reuses committed steps', { timeout: 15000 }, async t => {
  const { root, file, invoke } = await fixture(t);
  const id = randomUUID();
  const child = spawn(process.execPath, ['--input-type=module', '-e', `
    import {createBuiltinRegistry} from ${JSON.stringify(builtins)};
    import {workflowRun} from ${JSON.stringify(runner)};
    const [root, file, runId] = process.argv.slice(1);
    const registry = await createBuiltinRegistry(root);
    const resolve = registry.resolve.bind(registry);
    registry.resolve = (id, version) => {
      const entry = resolve(id, version);
      return id === 'project.select-source-file' ? { ...entry, async handler() {
        console.log('ready');
        await new Promise(resolve => setTimeout(resolve, 60000));
      } } : entry;
    };
    await workflowRun({ command: 'run', root, file, runId, registry });
  `, root, file, id], { stdio: ['ignore', 'pipe', 'inherit'] });
  t.after(() => { if (child.exitCode === null) child.kill('SIGKILL'); });
  const closed = once(child, 'close');
  const ready = await Promise.race([
    once(child.stdout, 'data').then(([data]) => data.toString().trim()),
    closed.then(() => 'closed'),
  ]);
  assert.equal(ready, 'ready');
  assert.equal((await invoke('resume', id, file)).diagnostics[0].code, 'RUN_LOCKED');
  child.kill('SIGKILL');
  await closed;

  assert.equal((await invoke('inspect', id)).data.state, 'incomplete');
  const resumed = await invoke('resume', id, file);
  assert.equal(resumed.status, 'success');
  assert.deepEqual(resumed.data.reused, ['inspect-project', 'discover-source']);
  assert.deepEqual(resumed.data.steps.map(step => step.attempt), [1, 1, 1]);
});

test('runnable operations exclude the existing project mutation handlers', async t => {
  const { file, invoke } = await fixture(t);
  await writeFile(file, JSON.stringify({
    schemaVersion: '1.0', id: 'flags', version: '1.0.0',
    steps: [{
      id: 'register', operation: 'feature-flags.register', operationVersion: '1.0.0', mode: 'preview',
      input: { target: 'flags.json', key: 'sample', enabled: false },
    }],
  }));
  assert.equal((await invoke('plan', file)).status, 'success');
  assert.equal((await invoke('run', file)).diagnostics[0].code, 'OPERATION_NOT_RUNNABLE');
});

test('a missing source directory blocks dependents and can be retried in the same run', async t => {
  const { root, file, invoke } = await fixture(t);
  const workflow = await readFile(file, 'utf8');
  await writeFile(file, workflow.replace('roots: [src]', 'roots: [future]')
    .replace('file: src/component.ts', 'file: future/component.ts'));
  const first = await invoke('run', file);
  assert.equal(first.status, 'failed');
  assert.deepEqual(first.data.steps.map(step => step.status), ['success', 'partial', 'pending']);
  assert.deepEqual((await invoke('evidence', first.data.id)).data.map(attempt => attempt.step),
    ['inspect-project', 'discover-source']);

  await mkdir(join(root, 'future'));
  await writeFile(join(root, 'future', 'component.ts'), 'export {};');
  const resumed = await invoke('resume', first.data.id, file);
  assert.equal(resumed.status, 'success');
  assert.deepEqual(resumed.data.reused, ['inspect-project']);
  assert.deepEqual(resumed.data.steps.map(step => step.attempt), [1, 2, 1]);
});
