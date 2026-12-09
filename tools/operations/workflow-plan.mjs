import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { isScalar, parseDocument, visit } from 'yaml';
import { normalizeRequest } from './contracts.mjs';
import { validateSchema } from './schema.mjs';

const namePattern = /^[a-z][a-z0-9-]{0,63}$/;
const versionPattern = /^\d+\.\d+\.\d+$/;
const maxWorkflowBytes = 256 * 1024;
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);

class WorkflowError extends Error {
  constructor(code, path, message) {
    super(message);
    this.diagnostic = { code, path, message };
  }
}

function fail(code, path, message) {
  throw new WorkflowError(code, path, message);
}

function checkRecord(value, fields, path) {
  if (!record(value) || Object.keys(value).some(key => !fields.includes(key))) {
    fail('INVALID_WORKFLOW', path, 'Expected an object with supported fields.');
  }
}

function parseWorkflow(source) {
  const document = parseDocument(source, { schema: 'core', strict: true, uniqueKeys: true });
  if (document.errors.length || document.warnings.length) {
    fail('INVALID_YAML', '$', 'Expected one YAML document with unique keys and supported tags.');
  }
  visit(document, {
    Alias() {
      fail('INVALID_YAML', '$', 'YAML aliases are unsupported.');
    },
    Pair(_key, pair) {
      if (!isScalar(pair.key) || typeof pair.key.value !== 'string' || pair.key.value === '<<') {
        fail('INVALID_YAML', '$', 'YAML mappings require explicit string keys.');
      }
    },
  });
  return document.toJS({ maxAliasCount: 0 });
}

// Bindings require the same validation constraints. Normalize annotations and
// the two unordered schema arrays without trying to infer schema subtyping.
function bindingSchema({ title, description, ...schema }) {
  if (schema.properties) {
    schema.properties = Object.fromEntries(
      Object.entries(schema.properties).map(([key, value]) => [key, bindingSchema(value)]),
    );
  }
  if (schema.items) schema.items = bindingSchema(schema.items);
  if (schema.required) schema.required = [...schema.required].sort();
  if (schema.enum) schema.enum = [...schema.enum].sort((a, b) =>
    JSON.stringify(a).localeCompare(JSON.stringify(b), 'en'));
  return schema;
}

function resolveStep(step, index, registry) {
  const path = `steps[${index}]`;
  checkRecord(step, ['id', 'operation', 'operationVersion', 'mode', 'dependsOn', 'input', 'bindings'], path);
  if (typeof step.id !== 'string' || !namePattern.test(step.id)) {
    fail('INVALID_WORKFLOW', `${path}.id`, 'Expected a lowercase step ID.');
  }
  const dependsOn = step.dependsOn === undefined ? [] : step.dependsOn;
  if (!Array.isArray(dependsOn) || !dependsOn.every(id => typeof id === 'string' && namePattern.test(id))
      || new Set(dependsOn).size !== dependsOn.length) {
    fail('INVALID_WORKFLOW', `${path}.dependsOn`, 'Expected unique step IDs.');
  }
  const normalized = normalizeRequest({
    schemaVersion: '1.0',
    operation: step.operation,
    operationVersion: step.operationVersion,
    input: step.input === undefined ? {} : step.input,
    options: { mode: step.mode },
  });
  if (!normalized.ok) {
    const issue = normalized.diagnostics[0];
    fail('INVALID_WORKFLOW', `${path}.${issue.path.replace(/^options\./, '')}`, issue.message);
  }
  const { operation, operationVersion, input, options } = normalized.request;
  const mode = step.mode === undefined ? 'preview' : options.mode;
  const entry = registry.resolve(operation, operationVersion);
  if (!entry) fail('UNKNOWN_OPERATION', path, `Operation ${operation}@${operationVersion} is unavailable.`);
  if (mode === 'apply' || !entry.manifest.modes.includes(mode)) {
    fail('UNSUPPORTED_MODE', `${path}.mode`, 'Choose a supported non-apply operation mode.');
  }
  const bindings = step.bindings === undefined ? {} : step.bindings;
  if (!record(bindings)) fail('INVALID_BINDING', `${path}.bindings`, 'Expected an input binding map.');
  return { id: step.id, operation, operationVersion, mode, dependsOn, input, bindings, path, manifest: entry.manifest };
}

function orderSteps(steps) {
  const pending = new Map([...steps.values()].map(step => [step.id, step.dependsOn.length]));
  const dependents = new Map([...steps.keys()].map(id => [id, []]));
  for (const step of steps.values()) {
    for (const dependency of step.dependsOn) {
      if (!steps.has(dependency)) {
        fail('UNKNOWN_DEPENDENCY', `${step.path}.dependsOn`, `Unknown step ${dependency}.`);
      }
      dependents.get(dependency).push(step.id);
    }
  }
  const ready = [...pending].filter(([, count]) => count === 0).map(([id]) => id);
  for (const id of ready) {
    for (const next of dependents.get(id)) {
      const remaining = pending.get(next) - 1;
      pending.set(next, remaining);
      if (remaining === 0) ready.push(next);
    }
  }
  if (ready.length !== steps.size) {
    fail('DEPENDENCY_CYCLE', 'steps', 'Workflow dependencies must be acyclic.');
  }
  return ready;
}

function validateInputs(step, steps) {
  const schema = step.manifest.inputSchema;
  for (const [field, binding] of Object.entries(step.bindings)) {
    const path = `${step.path}.bindings.${field}`;
    if (!record(binding) || Object.keys(binding).length !== 2
        || !Object.hasOwn(binding, 'step') || !Object.hasOwn(binding, 'output')
        || typeof binding.output !== 'string' || !step.dependsOn.includes(binding.step)) {
      fail('INVALID_BINDING', path, 'Reference a declared direct dependency and one of its outputs.');
    }
    if (Object.hasOwn(step.input, field) || !Object.hasOwn(schema.properties ?? {}, field)) {
      fail('INVALID_BINDING', path, 'Bind a declared input field without a literal value.');
    }
    const producer = steps.get(binding.step).manifest.outputSchema;
    if (!producer.required?.includes(binding.output) || !Object.hasOwn(producer.properties ?? {}, binding.output)) {
      fail('UNKNOWN_OUTPUT', path, 'The producer must declare and require the referenced output.');
    }
    const outputSchema = producer.properties[binding.output];
    if (!isDeepStrictEqual(bindingSchema(outputSchema), bindingSchema(schema.properties[field]))) {
      fail('INCOMPATIBLE_BINDING', path, 'Producer and consumer schemas must match.');
    }
  }
  const literalSchema = schema.required
    ? { ...schema, required: schema.required.filter(field => !Object.hasOwn(step.bindings, field)) }
    : schema;
  if (!validateSchema(literalSchema, step.input)) {
    fail('INVALID_INPUT', `${step.path}.input`, 'Provide valid literal values or bindings for the operation inputs.');
  }
}

export async function planWorkflow(file, registry, { includeInputs = false } = {}) {
  try {
    const handle = await open(file, constants.O_RDONLY | constants.O_NONBLOCK);
    let bytes;
    try {
      const info = await handle.stat();
      if (!info.isFile() || info.size > maxWorkflowBytes) {
        fail('INVALID_WORKFLOW_FILE', '$', 'Expected a regular workflow file of 256 KiB or less.');
      }
      const buffer = Buffer.alloc(maxWorkflowBytes + 1);
      let length = 0;
      while (length < buffer.length) {
        const { bytesRead } = await handle.read(buffer, length, buffer.length - length);
        if (bytesRead === 0) break;
        length += bytesRead;
      }
      if (length > maxWorkflowBytes) {
        fail('INVALID_WORKFLOW_FILE', '$', 'Expected a workflow file of 256 KiB or less.');
      }
      bytes = buffer.subarray(0, length);
    } finally {
      await handle.close();
    }
    const workflow = parseWorkflow(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    checkRecord(workflow, ['schemaVersion', 'id', 'version', 'watch', 'steps'], '$');
    if (workflow.schemaVersion !== '1.0' || typeof workflow.id !== 'string' || !namePattern.test(workflow.id)
        || typeof workflow.version !== 'string' || !versionPattern.test(workflow.version)
        || !Array.isArray(workflow.steps) || workflow.steps.length < 1 || workflow.steps.length > 128) {
      fail('INVALID_WORKFLOW', '$', 'Expected schema version 1.0, a workflow ID, a version, and 1–128 steps.');
    }
    const watch = workflow.watch === undefined ? [] : workflow.watch;
    if (!Array.isArray(watch) || watch.length > 64 || new Set(watch).size !== watch.length
        || !watch.every(file => typeof file === 'string' && file.length <= 240
          && file.split('/').every(part => /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(part)))) {
      fail('INVALID_WATCH', 'watch', 'Expected up to 64 unique project-relative file paths.');
    }
    const steps = new Map();
    for (const [index, definition] of workflow.steps.entries()) {
      const step = resolveStep(definition, index, registry);
      if (steps.has(step.id)) fail('DUPLICATE_STEP', `${step.path}.id`, `Step ${step.id} is already declared.`);
      steps.set(step.id, step);
    }
    const executionOrder = orderSteps(steps);
    for (const step of steps.values()) validateInputs(step, steps);
    return {
      status: 'success',
      data: {
        schemaVersion: workflow.schemaVersion,
        id: workflow.id,
        version: workflow.version,
        workflowSha256: createHash('sha256').update(bytes).digest('hex'),
        executionOrder,
        watch,
        steps: executionOrder.map(id => {
          const { manifest, path, input, ...step } = steps.get(id);
          return {
            ...step,
            package: manifest.package,
            literalInputs: Object.keys(input),
            ...(includeInputs ? { input } : {}),
            requiredInputs: manifest.inputSchema.required ?? [],
          };
        }),
      },
    };
  } catch (error) {
    if (error instanceof WorkflowError) return { status: 'failed', diagnostics: [error.diagnostic] };
    if (error.code === 'ENOENT' || error.code === 'EACCES' || error.code === 'EISDIR') {
      return { status: 'failed', diagnostics: [{ code: 'WORKFLOW_UNREADABLE', path: '$', message: 'Cannot read workflow file.' }] };
    }
    if (error.code === 'ERR_ENCODING_INVALID_ENCODED_DATA') {
      return { status: 'failed', diagnostics: [{ code: 'INVALID_YAML', path: '$', message: 'Expected UTF-8 YAML.' }] };
    }
    throw error;
  }
}
