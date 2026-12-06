import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createBuiltinRegistry, executeBuiltin } from '../operations/builtins.mjs';
import { planWorkflow } from '../operations/workflow-plan.mjs';

const cli = fileURLToPath(new URL('../operations/cli.mjs', import.meta.url));
const repo = fileURLToPath(new URL('../../', import.meta.url));
const workbranch = join(repo, 'apps/project-tree');
const execute = promisify(execFile);

function pilotSteps() {
  return [
    {
      id: 'confirm',
      operation: 'project.select-source-file',
      operationVersion: '1.0.0',
      dependsOn: ['discover'],
      input: { file: 'src/work-item-types.component.ts' },
      bindings: { files: { step: 'discover', output: 'files' } },
    },
    {
      id: 'discover',
      operation: 'project.source-files',
      operationVersion: '1.0.0',
      input: { roots: ['src'] },
    },
  ];
}

test('the repository CLI dry runs the Workbranch pilot', async () => {
  const { stdout } = await execute(process.execPath, [
    cli, 'workflow', 'plan', '.accelerator/workflows/workbranch-component.yaml', '--root', workbranch,
  ], { cwd: repo });
  const result = JSON.parse(stdout);
  assert.equal(result.status, 'success');
  assert.match(result.data.workflowSha256, /^[0-9a-f]{64}$/);
  assert.deepEqual(result.data.executionOrder, ['inspect-project', 'discover-source', 'confirm-component']);
  assert.deepEqual(result.data.steps[2].requiredInputs, ['files', 'file']);
  assert.deepEqual(result.data.steps[2].bindings, { files: { step: 'discover-source', output: 'files' } });
  assert.deepEqual(result.data.steps[2].literalInputs, ['file']);
});

test('the Workbranch discovery evidence satisfies the source selection operation', async () => {
  const operation = (operation, input) => executeBuiltin(workbranch, {
    schemaVersion: '1.0', operation, operationVersion: '1.0.0', input,
  });
  const inventory = await operation('project.source-files', { roots: ['src'] });
  assert.equal(inventory.status, 'success');
  const file = 'src/work-item-types.component.ts';
  const selection = await operation('project.select-source-file', { file, files: inventory.data.files });
  assert.equal(selection.status, 'success');
  assert.deepEqual(selection.data, { file });
  const missing = await operation('project.select-source-file', { file, files: [] });
  assert.equal(missing.diagnostics[0].code, 'SOURCE_FILE_NOT_IN_INVENTORY');
});

test('workflow plans reject invalid graph edges, contracts, and YAML', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'accelerator-workflow-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, 'workflow.yaml');
  const registry = await createBuiltinRegistry(workbranch);
  const write = steps => writeFile(file, JSON.stringify({ schemaVersion: '1.0', id: 'test', version: '1.0.0', steps }));
  const steps = pilotSteps();
  await write(steps);
  assert.deepEqual((await planWorkflow(file, registry)).data.executionOrder, ['discover', 'confirm']);

  for (const [code, change] of [
    ['UNKNOWN_OPERATION', ([confirm]) => { confirm.operationVersion = '2.0.0'; }],
    ['UNKNOWN_DEPENDENCY', ([confirm]) => { confirm.dependsOn = ['elsewhere']; }],
    ['DEPENDENCY_CYCLE', ([, discover]) => { discover.dependsOn = ['confirm']; }],
    ['DUPLICATE_STEP', ([, discover]) => { discover.id = 'confirm'; }],
    ['UNSUPPORTED_MODE', ([confirm]) => { confirm.mode = 'apply'; }],
    ['INVALID_INPUT', ([confirm]) => { delete confirm.bindings; }],
    ['INVALID_INPUT', ([confirm]) => { delete confirm.input; }],
    ['INVALID_BINDING', ([confirm]) => { confirm.dependsOn = []; }],
    ['INVALID_BINDING', ([confirm]) => { confirm.input.files = []; }],
    ['UNKNOWN_OUTPUT', ([confirm]) => { confirm.bindings.files.output = 'missing'; }],
    ['INCOMPATIBLE_BINDING', ([confirm]) => {
      delete confirm.input.file;
      confirm.bindings = { file: { step: 'discover', output: 'files' } };
    }],
  ]) {
    const steps = pilotSteps();
    change(steps);
    await write(steps);
    const result = await planWorkflow(file, registry);
    assert.equal(result.diagnostics?.[0].code, code);
  }

  await writeFile(file, JSON.stringify({
    schemaVersion: '1.0', id: 'test', version: '1.0.0', watch: ['../outside.txt'], steps: pilotSteps(),
  }));
  assert.equal((await planWorkflow(file, registry)).diagnostics?.[0].code, 'INVALID_WATCH');

  for (const source of [
    "schemaVersion: '1.0'\nschemaVersion: '1.0'\n",
    'id: &id workbranch\nversion: *id\n',
    'id: !custom workbranch\n',
    '1: numeric key\n',
    'id: one\n---\nid: two\n',
  ]) {
    await writeFile(file, source);
    assert.equal((await planWorkflow(file, registry)).diagnostics?.[0].code, 'INVALID_YAML');
  }
});
