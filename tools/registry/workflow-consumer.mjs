// Verify the actual tooling tarball in clean Angular and React project directories.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const repo = resolve(import.meta.dirname, '../..');
const temp = await mkdtemp(join(tmpdir(), 'accelerator-workflow-consumers-'));
const node = process.execPath;
const npm = 'npm';
const options = cwd => ({ cwd, timeout: 240000, maxBuffer: 8 * 1024 * 1024 });
const run = async (cwd, command, ...args) => (await exec(command, args, options(cwd))).stdout;
const write = (cwd, name, content) => writeFile(join(cwd, name), content);
const json = object => JSON.stringify(object, null, 2) + '\n';

async function pack(directory) {
  const [result] = JSON.parse(await run(directory, npm, 'pack', '--json', '--ignore-scripts', '--pack-destination', temp));
  return join(temp, result.filename);
}

function config(framework, file, extension) {
  const operation = (id, name, input, rest = {}) => ({
    id, operation: name, operationVersion: '1.0.0', input, ...rest,
  });
  return {
    schemaVersion: '1.0', id: framework + '-adoption', version: '1.0.0', watch: [file, 'package-lock.json'],
    steps: [
      operation('inventory', 'project.inspect', {}, { mode: 'inspect' }),
      operation('discover', 'project.source-files', { roots: ['src'] }, { mode: 'inspect' }),
      operation('select', 'project.select-source-file', { file }, {
        mode: 'inspect', dependsOn: ['discover'], bindings: { files: { step: 'discover', output: 'files' } },
      }),
      ...(extension ? [operation('summarize', 'example.summarize-source', {}, {
        mode: 'inspect', dependsOn: ['select'], bindings: { file: { step: 'select', output: 'file' } },
      })] : []),
      ...['test', 'build'].map(check => operation(check, 'project.check', { check }, { mode: 'verify', dependsOn: ['select'] })),
    ],
  };
}

async function consumer(archive, plugin, framework) {
  const name = framework + '-consumer';
  const directory = join(temp, name);
  await run(temp, node, join(repo, 'packages/tooling/dist/modules/create-accelerate/dist/cli.mjs'),
    name, '--template', framework);
  const file = framework === 'angular' ? 'src/main.ts' : 'src/main.tsx';
  const react = framework === 'react';
  // This checkout starts with its own native button and an existing click handler.
  const baseline = `import {createRoot} from 'react-dom/client';
import {useState} from 'react';
export function Review() {
  const [reviewed, setReviewed] = useState(false);
  const markReviewed = () => setReviewed(true);
  return <main className="acc-theme"><button type="button" onClick={markReviewed}>Review</button>
    <output>{reviewed ? 'Reviewed' : 'Pending'}</output></main>;
}
createRoot(document.getElementById('root')!).render(<Review />);
`;
  if (react) {
    await write(directory, file, baseline);
    await write(directory, 'workflow.json', json(config(framework, file, false)));
  }
  await run(directory, npm, 'install', '--save-dev', '--no-audit', '--no-fund', '--ignore-scripts', archive,
    ...(react ? [plugin] : []));
  const invoke = async (success, ...args) => {
    const argsWithJson = [join(directory, 'node_modules/.bin/accelerator-workflow'), ...args, '--json'];
    try {
      const result = JSON.parse(await run(directory, node, ...argsWithJson));
      assert.equal(success, true, JSON.stringify(result));
      return result;
    } catch (error) {
      if (!error.stdout || error.code !== 1) throw error;
      const result = JSON.parse(error.stdout);
      assert.equal(success, false, JSON.stringify(result));
      return result;
    }
  };
  let approval = [];
  if (react) {
    // Verify the existing app before touching its adopted component.
    assert.equal((await invoke(true, 'run', 'workflow.json', '--allow-checks')).data.state, 'complete');
    await run(directory, npm, 'install', '--no-audit', '--no-fund', '--ignore-scripts',
      '@acceleratorsdk/react@0.4.0', '@acceleratorsdk/ui@0.4.0');
    await write(directory, file, baseline
      .replace("import {useState} from 'react';", "import {useState} from 'react';\nimport {Button} from '@acceleratorsdk/react/components';\nimport '@acceleratorsdk/ui/theme.css';")
      .replace('<button type="button" onClick={markReviewed}>Review</button>',
        '<Button type="button" onClick={markReviewed}>Review</Button>'));
    await write(directory, 'src/button-contract.test.tsx', `import {expect,it,vi} from 'vitest';
import {Button} from '@acceleratorsdk/react/components';
it('preserves the host button and click callback', () => {
  const handler = vi.fn();
  const button = Button({type:'button',onClick:handler,children:'Review'});
  expect(button.type).toBe('button');
  expect(button.props.type).toBe('button');
  button.props.onClick();
  expect(handler).toHaveBeenCalledOnce();
});
`);
    await write(directory, 'workflow.json', json(config(framework, file, true)));
    const inspected = await invoke(true, 'extension', 'inspect', '@acceleratorsdk/workflow-example',
      '1.0.0', 'example.summarize-source', '1.0.0');
    assert.equal(inspected.data.allowExecution, false);
    assert.equal((await invoke(false, 'run', 'workflow.json', '--allow-checks')).diagnostics[0].code, 'UNKNOWN_OPERATION');
    await write(directory, 'approval.json', json(inspected.data));
    approval = ['--approval', 'approval.json'];
    assert.equal((await invoke(false, 'plan', 'workflow.json', ...approval)).diagnostics[0].code, 'EXTENSION_NOT_AUTHORIZED');
    await write(directory, 'approval.json', json({ ...inspected.data, allowExecution: true, sha256: '0'.repeat(64) }));
    assert.equal((await invoke(false, 'plan', 'workflow.json', ...approval)).diagnostics[0].code, 'EXTENSION_NOT_AUTHORIZED');
    await write(directory, 'approval.json', json({ ...inspected.data, allowExecution: true }));
  } else await write(directory, 'workflow.json', json(config(framework, file, false)));

  assert.equal((await invoke(true, 'plan', 'workflow.json', ...approval)).status, 'success');
  assert.equal((await invoke(false, 'run', 'workflow.json', ...approval)).diagnostics[0].code, 'CHECKS_NOT_AUTHORIZED');
  const result = await invoke(true, 'run', 'workflow.json', '--allow-checks', ...approval);
  assert.equal(result.data.state, 'complete');
  const resumed = await invoke(true, 'resume', result.data.id, 'workflow.json', '--allow-checks', ...approval);
  assert.deepEqual(resumed.data.reused, ['inventory', 'discover', 'select']);
  const inventory = await invoke(true, 'evidence', result.data.id, 'inventory');
  assert.ok(inventory.data[0].output.frameworks.includes(framework));
  if (react) {
    const summary = await invoke(true, 'evidence', result.data.id, 'summarize');
    assert.equal(summary.data.at(-1).output.summary, 'Reviewed source scope: src/main.tsx');
  }
  const lock = JSON.parse(await readFile(join(directory, 'package-lock.json'), 'utf8'));
  assert.equal(Object.keys(lock.packages).some(name => /(^|[/@-])swamp($|[/.-])/i.test(name)), false);
  console.log(`${framework} consumer passed installed CLI, checks, resume, and dependency verification`);
}

try {
  const archive = await pack(join(repo, 'packages/tooling'));
  const plugin = await pack(join(repo, 'docs/examples/workflow-extension'));
  const results = await Promise.allSettled(['angular', 'react'].map(framework => consumer(archive, plugin, framework)));
  const failures = results.filter(result => result.status === 'rejected');
  if (failures.length) throw new AggregateError(failures.map(result => result.reason));
} finally {
  await rm(temp, { recursive: true, force: true });
}
