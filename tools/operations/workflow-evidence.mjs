import { createHash, randomUUID } from 'node:crypto';
import { link, lstat, mkdir, open, readdir, readFile, realpath, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { acquireProjectLock, inspectProjectLock, removeStaleProjectLock } from '../../packages/tooling-patches/src/lock.mjs';

const runIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const attemptPattern = /^([a-z][a-z0-9-]*)--([1-9]\d*)\.json$/;
export const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export class EvidenceError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

async function directory(parent, name, create = false) {
  const path = join(parent, name);
  if (create) await mkdir(path, { mode: 0o700 }).catch(error => {
    if (error.code !== 'EEXIST') throw error;
  });
  const stat = await lstat(path);
  if (!stat.isDirectory() || await realpath(path) !== path) {
    throw new EvidenceError('UNSAFE_EVIDENCE_DIRECTORY', 'Expected an ordinary local evidence directory.');
  }
  return path;
}

export async function runDirectory(root, runId, create = false) {
  if (!runIdPattern.test(runId)) throw new EvidenceError('INVALID_RUN_ID', 'Expected a version 4 UUID.');
  const base = await directory(root, '.accelerator', create);
  const runs = await directory(base, 'runs', create);
  if (create) {
    await mkdir(join(runs, runId), { mode: 0o700 }).catch(error => {
      if (error.code === 'EEXIST') throw new EvidenceError('RUN_ALREADY_EXISTS', 'This run ID already exists. Resume it instead.');
      throw error;
    });
  }
  return directory(runs, runId);
}

export async function writeEvidence(directory, name, record) {
  const encoded = JSON.stringify(record);
  const temporary = join(directory, `.${randomUUID()}.tmp`);
  const handle = await open(temporary, 'wx', 0o600);
  try {
    try {
      await handle.writeFile(encoded);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await link(temporary, join(directory, name));
  } finally {
    await unlink(temporary);
  }
}

export async function readEvidence(directory, filename) {
  try {
    const path = join(directory, filename);
    const stat = await lstat(path);
    if (!stat.isFile() || stat.size > 16 * 1024 * 1024) throw Error('Invalid evidence file');
    return JSON.parse(await readFile(path, 'utf8'));
  } catch {
    throw new EvidenceError('INVALID_EVIDENCE', `Unable to read ${filename}.`);
  }
}

export async function readAttempts(directory, run) {
  const records = [];
  for (const name of await readdir(directory)) {
    const match = attemptPattern.exec(name);
    if (!match) continue;
    const [, step, attempt] = match;
    const entry = await readEvidence(directory, name);
    const { recordSha256, ...record } = entry ?? {};
    if (entry?.schemaVersion !== '1.0' || entry.runId !== run.id || entry.step !== step
        || entry.attempt !== Number(attempt) || !run.steps.includes(step) || !Array.isArray(entry.dependencies)
        || recordSha256 !== digest(record) || !Object.hasOwn(entry, 'output') || entry.outputSha256 !== digest(entry.output)) {
      throw new EvidenceError('INVALID_EVIDENCE', `Evidence integrity check failed for ${name}.`);
    }
    records.push(entry);
  }
  return records.sort((a, b) => run.steps.indexOf(a.step) - run.steps.indexOf(b.step) || a.attempt - b.attempt);
}

export async function lockRun(directory) {
  try {
    return await acquireProjectLock(directory);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  if ((await inspectProjectLock(directory)).status === 'stale') {
    const result = await removeStaleProjectLock(directory, { apply: true, exclusiveMaintenance: true });
    if (['success', 'no-op'].includes(result.status)) {
      try {
        return await acquireProjectLock(directory);
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
      }
    }
  }
  throw new EvidenceError('RUN_LOCKED', 'Another process owns this run or the lock could not be recovered.');
}
