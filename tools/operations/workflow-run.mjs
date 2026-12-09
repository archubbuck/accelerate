import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { realpath } from 'node:fs/promises';
import { promisify } from 'node:util';
import { executeOperation } from './engine.mjs';
import { snapshotFile } from '../../packages/tooling-patches/src/patches.mjs';
import { discoverSourceFiles, inspectProject } from './project.mjs';
import { validateSchema } from './schema.mjs';
import { planWorkflow } from './workflow-plan.mjs';
import {
  digest, EvidenceError, lockRun, readAttempts, readEvidence, runDirectory, writeEvidence,
} from './workflow-evidence.mjs';

const exec = promisify(execFile);
const observations = new Map([
  ['project.inspect', root => inspectProject(root)],
  ['project.source-files', (root, input) => discoverSourceFiles(root, input)],
  ['project.select-source-file', () => null],
  ['project.check', root => inspectProject(root)],
]);
const successful = status => status === 'success' || status === 'no-op';
const metaFile = 'run.json';
const concurrency = 4;

async function sourceRevision(root) {
  try {
    const { stdout } = await exec('git', ['rev-parse', '--verify', 'HEAD'], { cwd: root, timeout: 5000 });
    return stdout.trim();
  } catch {
    return null;
  }
}

async function watchFiles(root, files) {
  const snapshots = [];
  for (const file of files) {
    try {
      snapshots.push([file, (await snapshotFile(root, file)).hash]);
    } catch {
      throw new EvidenceError('WORKFLOW_WATCH_UNAVAILABLE', `Cannot hash watched project file ${file}.`);
    }
  }
  return snapshots;
}

function publicAttempt({ output, ...attempt }) {
  return attempt;
}

async function readRun(directory, id) {
  const { recordSha256, ...run } = await readEvidence(directory, metaFile) ?? {};
  if (run.schemaVersion !== '1.0' || run.id !== id || !Array.isArray(run.steps)
      || recordSha256 !== digest(run)) {
    throw new EvidenceError('INVALID_EVIDENCE', 'Run metadata failed its integrity check.');
  }
  return run;
}

function summarize(run, attempts) {
  const latest = new Map(attempts.map(attempt => [attempt.step, attempt]));
  const current = new Map();
  const steps = run.steps.map(step => {
    const entry = latest.get(step);
    if (!entry) return { step, status: 'pending' };
    if (!entry.dependencies.every(([id, hash]) => current.get(id)?.recordSha256 === hash)) {
      return { step, status: 'stale' };
    }
    if (successful(entry.status)) current.set(step, entry);
    return publicAttempt(entry);
  });
  const state = steps.every(step => successful(step.status))
    ? 'complete'
    : steps.some(step => !['pending', 'stale'].includes(step.status) && !successful(step.status)) ? 'failed' : 'incomplete';
  return { ...run, state, steps };
}

function boundInput(step, completed) {
  const input = Object.entries(step.input);
  for (const [field, binding] of Object.entries(step.bindings)) {
    const artifact = completed.get(binding.step).output;
    if (!Object.hasOwn(artifact, binding.output)) {
      throw new EvidenceError('WORKFLOW_OUTPUT_MISSING', `Expected output ${binding.output} from step ${binding.step}.`);
    }
    input.push([field, artifact[binding.output]]);
  }
  return Object.fromEntries(input);
}

async function performStep({ step, previous, completed, plan, run, root, directory, registry, extensions }) {
  const input = boundInput(step, completed);
  const manifest = registry.resolve(step.operation, step.operationVersion).manifest;
  const extension = extensions.get(step.operation);
  const observe = observations.get(step.operation) ?? (() => extension);
  const snapshot = async () => ({
    revision: await sourceRevision(root),
    watch: await watchFiles(root, plan.watch),
    operation: await Promise.resolve().then(() => observe(root, input)).catch(() => ({ unavailable: true })),
  });
  const before = await snapshot();
  const dependencies = step.dependsOn.map(id => [id, completed.get(id).recordSha256]);
  const inputSha256 = digest({
    workflow: plan.workflowSha256, mode: step.mode, manifest, input, observed: before,
    dependencies,
  });
  if (!extension && step.operation !== 'project.check' && previous
      && successful(previous.status) && previous.inputSha256 === inputSha256) {
    return { entry: previous, reused: true };
  }

  const startedAt = new Date().toISOString();
  const result = await executeOperation(registry, {
    schemaVersion: '1.0', operation: step.operation, operationVersion: step.operationVersion,
    options: { mode: step.mode }, input, context: { projectRoot: root },
  }, { validateSchema });
  const changed = digest(before) !== digest(await snapshot());
  const status = changed ? 'conflict' : result.status;
  const output = successful(status) ? result.data : null;
  const record = {
    schemaVersion: '1.0', runId: run.id, step: step.id, attempt: (previous?.attempt ?? 0) + 1,
    operation: step.operation, operationVersion: step.operationVersion,
    startedAt, finishedAt: new Date().toISOString(), revision: before.revision,
    status, dependencies, inputSha256, outputSha256: digest(output), output,
    ...(extension ? { extension } : {}),
    diagnosticCodes: changed ? ['WORKFLOW_INPUT_CHANGED_DURING_STEP'] : result.diagnostics.map(issue => issue.code),
  };
  const entry = { ...record, recordSha256: digest(record) };
  await writeEvidence(directory, `${step.id}--${entry.attempt}.json`, entry);
  return { entry, reused: false };
}

async function executeGraph(root, directory, run, plan, registry, extensions) {
  const previous = new Map((await readAttempts(directory, run)).map(attempt => [attempt.step, attempt]));
  const pending = new Map(plan.steps.map(step => [step.id, step]));
  const completed = new Map();
  const reused = [];
  while (pending.size) {
    const ready = [...pending.values()].filter(step => step.dependsOn.every(id => successful(completed.get(id)?.status)));
    if (ready.length === 0) break;
    for (let offset = 0; offset < ready.length; offset += concurrency) {
      const batch = ready.slice(offset, offset + concurrency);
      // Wait for every writer in the batch before releasing the run lock on error.
      const results = await Promise.allSettled(batch.map(step => performStep({
        step, previous: previous.get(step.id), completed, plan, run, root, directory, registry, extensions,
      })));
      const failure = results.find(result => result.status === 'rejected');
      if (failure) throw failure.reason;
      for (const { value: { entry, reused: reuse } } of results) {
        if (reuse) reused.push(entry.step);
        completed.set(entry.step, entry);
        pending.delete(entry.step);
      }
    }
  }
  const data = summarize(run, [...completed.values()]);
  return { status: data.state === 'complete' ? 'success' : 'failed', data: { ...data, reused } };
}

export async function workflowRun({ command, root, registry, file, runId, step, allowChecks = false, extensions = new Map() }) {
  try {
    root = await realpath(root);
    if (command === 'inspect' || command === 'evidence') {
      const directory = await runDirectory(root, runId);
      const run = await readRun(directory, runId);
      const attempts = await readAttempts(directory, run);
      if (step !== undefined && !run.steps.includes(step)) {
        throw new EvidenceError('UNKNOWN_STEP', 'The run does not contain that step.');
      }
      return { status: 'success', data: command === 'inspect'
        ? summarize(run, attempts)
        : attempts.filter(entry => step === undefined || entry.step === step) };
    }

    const planned = await planWorkflow(file, registry, { includeInputs: true });
    if (planned.status !== 'success') return planned;
    const plan = planned.data;
    for (const step of plan.steps) {
      if (step.operation === 'project.check' && !allowChecks) {
        throw new EvidenceError('CHECKS_NOT_AUTHORIZED', 'Use --allow-checks to run the selected project’s npm scripts.');
      }
      const builtin = step.operationVersion === '1.0.0' && observations.has(step.operation);
      if (!builtin && extensions.get(step.operation)?.version !== step.operationVersion) {
        throw new EvidenceError('OPERATION_NOT_RUNNABLE', `${step.operation}@${step.operationVersion} is available for planning only.`);
      }
    }

    const create = command === 'run';
    const id = runId ?? randomUUID();
    await watchFiles(root, plan.watch);
    const directory = await runDirectory(root, id, create);
    if (create) {
      const run = {
        schemaVersion: '1.0', id, workflow: plan.id, version: plan.version, workflowSha256: plan.workflowSha256,
        createdAt: new Date().toISOString(), steps: plan.executionOrder,
      };
      await writeEvidence(directory, metaFile, { ...run, recordSha256: digest(run) });
    }
    const run = await readRun(directory, id);
    if (run.workflowSha256 !== plan.workflowSha256) {
      throw new EvidenceError('WORKFLOW_CHANGED', 'The YAML changed since this run started. Use a new run ID.');
    }

    const lock = await lockRun(directory);
    try {
      return await executeGraph(root, directory, run, plan, registry, extensions);
    } finally {
      await lock.release();
    }
  } catch (error) {
    if (error instanceof EvidenceError || error.code === 'ENOENT') {
      return { status: 'failed', diagnostics: [{
        code: error instanceof EvidenceError ? error.code : 'WORKFLOW_PATH_UNAVAILABLE',
        message: error instanceof EvidenceError ? error.message : 'The project or run directory does not exist.',
      }] };
    }
    throw error;
  }
}
