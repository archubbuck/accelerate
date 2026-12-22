import { parseArgs } from 'node:util';
import { EvidenceError } from './workflow-evidence.mjs';
import { createWorkflowRegistry } from './workflow-operations.mjs';

const usage = `accelerator-workflow <command> [--root PATH] [--json]

  list | describe OPERATION
  plan WORKFLOW
  run WORKFLOW [RUN_ID]
  resume RUN_ID WORKFLOW
  inspect RUN_ID | evidence RUN_ID [STEP]
  extension inspect PACKAGE PACKAGE_VERSION OPERATION OPERATION_VERSION

Use --allow-checks for project npm scripts. Use --approval FILE for an exact extension approval.`;
const statusOk = status => ['success', 'no-op'].includes(status);

export async function workflowCommand(args, { createRegistry = createWorkflowRegistry, defaultJson = false } = {}) {
  let json = defaultJson || args.includes('--json');
  try {
    const { values, positionals: [command, first, second, ...tail] } = parseArgs({
      args, allowPositionals: true, options: {
        root: { type: 'string', default: process.cwd() },
        json: { type: 'boolean' },
        help: { type: 'boolean' },
        approval: { type: 'string' },
        'allow-checks': { type: 'boolean' },
      },
    });
    json = defaultJson || values.json === true;
    if (values.help || command === undefined) return { status: 'success', data: usage, json };
    const root = values.root;
    const result = await dispatch({ command, first, second, tail, root, values, createRegistry });
    return { ...result, json, command };
  } catch (error) {
    return { status: 'failed', json, diagnostics: [{
      code: error instanceof EvidenceError ? error.code : 'WORKFLOW_CLI_FAILED',
      message: error instanceof EvidenceError ? error.message : 'Invalid arguments or inaccessible workflow state. See --help.',
    }] };
  }
}

async function dispatch({ command, first, second, tail, root, values, createRegistry }) {
  if (command === 'extension' && first === 'inspect' && second && tail.length === 3) {
    const { inspectHandlerIntegrity } = await import('./workflow-extensions.mjs');
    const [packageVersion, id, operationVersion] = tail;
    const request = { packageName: second, packageVersion, id, operationVersion };
    const evidence = await inspectHandlerIntegrity(root, request);
    if (evidence.status !== 'inspected') {
      throw new EvidenceError('EXTENSION_UNAVAILABLE', 'The installed extension could not be resolved.');
    }
    return { status: 'success', data: {
      ...request, handler: evidence.entry.handler, exportName: evidence.entry.exportName,
      sha256: evidence.sha256, manifestSha256: evidence.manifestSha256, allowExecution: false,
    } };
  }
  const valid = (command === 'list' && first === undefined)
    || (['describe', 'plan', 'inspect'].includes(command) && first && second === undefined)
    || (['run', 'evidence'].includes(command) && first && tail.length === 0)
    || (command === 'resume' && first && second && tail.length === 0);
  if (!valid || tail.length !== 0) throw new EvidenceError('WORKFLOW_USAGE', usage);
  if (command === 'inspect' || command === 'evidence') {
    const { workflowRun } = await import('./workflow-run.mjs');
    return workflowRun({ command, root, runId: first, step: second });
  }

  const registry = await createRegistry(root);
  let extensions;
  if (values.approval) {
    const { registerApprovedExtension } = await import('./workflow-extensions.mjs');
    extensions = await registerApprovedExtension(root, registry, values.approval);
  }
  if (command === 'list') return { status: 'success', data: registry.list() };
  if (command === 'describe') {
    const manifests = registry.list().filter(manifest => manifest.id === first);
    if (!manifests.length) throw new EvidenceError('UNKNOWN_OPERATION', `Operation ${first} is unavailable.`);
    return { status: 'success', data: manifests };
  }
  if (command === 'plan') {
    const { planWorkflow } = await import('./workflow-plan.mjs');
    return planWorkflow(first, registry);
  }
  const { workflowRun } = await import('./workflow-run.mjs');
  return workflowRun({
    command, root, registry, extensions, allowChecks: values['allow-checks'],
    file: command === 'run' ? first : second, runId: command === 'run' ? second : first,
  });
}

export function printWorkflowResult({ json, command, ...result }, log = console.log) {
  const { data, diagnostics = [] } = result;
  if (json) log(JSON.stringify(result, null, 2));
  else if (typeof data === 'string') log(data);
  else if (diagnostics.length) log(diagnostics.map(({ code, message, path }) => `${code}${path ? ' at ' + path : ''}  ${message}`).join('\n'));
  else if (data?.steps) {
    log([`${data.workflow ?? data.id}@${data.version}${data.state ? '  ' + data.state + '  ' + data.id : ''}`,
      ...data.steps.map(step => [
        step.step ?? step.id,
        step.status ?? `${step.operation}@${step.operationVersion}`,
        step.attempt ? `attempt ${step.attempt}` : step.dependsOn?.length ? `after ${step.dependsOn.join(', ')}` : '',
        step.diagnosticCodes?.join(', '),
      ].filter(Boolean).join('  ')),
      ...(data.reused?.length ? [`Reused ${data.reused.join(', ')}`] : []),
    ].join('\n'));
  } else if (command === 'list') {
    log(data.map(item => `${item.id}@${item.version}  ${item.description}`).join('\n'));
  } else log(JSON.stringify(data, null, 2));
  return statusOk(result.status) ? 0 : 1;
}
