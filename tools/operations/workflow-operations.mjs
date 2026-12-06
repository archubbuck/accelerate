import { spawn } from 'node:child_process';
import { OperationRegistry } from './engine.mjs';
import {
 inspectProject, inspectWorkspace, classifyPackage, inspectSourceLayout,
 inspectInstalledCapabilities, inspectConfigInheritance, discoverSourceFiles,
} from './project.mjs';

const checks = ['test', 'build', 'typecheck'];

function executeCheck(root, check) {
 const executable = process.platform === 'win32' ? 'npm.cmd' : 'npm';
 const environment = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  /^(path|home|userprofile|systemroot|windir|temp|tmp|tmpdir|ci)$/i.test(key)));
 // The selected project owns these scripts. Discard their output before it reaches evidence.
 return new Promise(resolve => {
  const child = spawn(executable, ['run', check], {
   cwd: root, env: environment, stdio: 'ignore', shell: process.platform === 'win32',
   detached: process.platform !== 'win32',
  });
  let timedOut = false;
  const timeout = setTimeout(() => {
   timedOut = true;
   try {
    if (process.platform !== 'win32') process.kill(-child.pid, 'SIGKILL');
    else child.kill('SIGKILL');
   } catch { /* The process may already have exited. */ }
  }, 180000);
  child.once('error', () => {
   clearTimeout(timeout);
   resolve({ status: 'failed', diagnostics: [{ code: 'CHECK_START_FAILED' }] });
  });
  child.once('close', (code, signal) => {
   clearTimeout(timeout);
   resolve(code === 0 && !timedOut && !signal
    ? { status: 'success', data: { check, exitCode: code } }
    : { status: 'failed', diagnostics: [{ code: timedOut ? 'CHECK_TIMED_OUT' : 'CHECK_FAILED' }] });
  });
 });
}

export function registerProjectOperations(registry, root) {
 registry.register({id:'project.inspect',version:'1.0.0',package:'@accelerate/tooling-project',description:'Inspect root project metadata',mutatesProject:false,modes:['inspect','preview'],inputSchema:{type:'object',additionalProperties:false},outputSchema:{type:'object'}},async()=>({status:'success',data:await inspectProject(root)}));
 const projectBase={version:'1.0.0',package:'@accelerate/tooling-project',mutatesProject:false,modes:['inspect','preview'],outputSchema:{type:'object'}};
 for(const [id,description,handler] of [
  ['workspace','Inspect supported workspace membership',inspectWorkspace],
  ['classify','Classify project package roles',classifyPackage],
  ['source-layout','Inspect conventional source layout',inspectSourceLayout],
  ['capabilities','Inspect installed operation declarations',inspectInstalledCapabilities]
 ]){
  registry.register({...projectBase,id:'project.'+id,description,inputSchema:{type:'object',additionalProperties:false}},async()=>({status:'success',data:await handler(root)}));
 }
 registry.register({...projectBase,id:'project.config-inheritance',description:'Inspect bounded local JSON config inheritance',inputSchema:{type:'object',additionalProperties:false,properties:{configPath:{type:'string',minLength:1}}}},async request=>{const data=await inspectConfigInheritance(root,request.input.configPath);return {status:data.inheritanceResolved?'success':'partial',data};});
 const sourcePath = { type: 'string', minLength: 1 };
 const sourcePaths = { type: 'array', items: sourcePath };
 registry.register({
  ...projectBase,
  id: 'project.source-files',
  description: 'Discover candidate source files in explicit roots',
  inputSchema: { type: 'object', additionalProperties: false, properties: { roots: sourcePaths } },
  outputSchema: { type: 'object', required: ['files'], properties: { files: sourcePaths } },
 }, async request => {
  const data = await discoverSourceFiles(root, request.input);
  return { status: data.complete ? 'success' : 'partial', data };
 });
 registry.register({
  ...projectBase,
  id: 'project.select-source-file',
  description: 'Confirm the proposed source file is present in a discovered inventory',
  inputSchema: {
   type: 'object', additionalProperties: false, required: ['files', 'file'],
   properties: { files: sourcePaths, file: sourcePath },
  },
  outputSchema: { type: 'object', additionalProperties: false, required: ['file'], properties: { file: sourcePath } },
 }, ({ input: { files, file } }) => files.includes(file)
  ? { status: 'success', data: { file } }
  : { status: 'failed', diagnostics: [{
   code: 'SOURCE_FILE_NOT_IN_INVENTORY', severity: 'error',
   message: 'The selected source file is outside the discovered inventory.',
  }] });
 registry.register({
  ...projectBase,
  id: 'project.check',
  package: '@acceleratorsdk/tooling',
  description: 'Run a named npm test, build or typecheck script in an explicitly trusted project',
  mutatesProject: true,
  modes: ['verify'],
  inputSchema: {
   type: 'object', additionalProperties: false, required: ['check'], properties: { check: { enum: checks } },
  },
  outputSchema: {
   type: 'object', additionalProperties: false, required: ['check', 'exitCode'],
   properties: { check: { enum: checks }, exitCode: { const: 0 } },
  },
 }, request => executeCheck(root, request.input.check));
 return registry;
}

export function createWorkflowRegistry(root) {
 return registerProjectOperations(new OperationRegistry(), root);
}
