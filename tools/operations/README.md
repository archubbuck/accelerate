# Agent Operations (experimental)
Run from the Accelerate checkout using Node.js. This is not yet an installed npm CLI.

```sh
node tools/operations/cli.mjs list
node tools/operations/cli.mjs describe feature-flags.register
node tools/operations/cli.mjs execute request.json --root /path/to/consumer > plan.json
node tools/operations/cli.mjs apply-plan plan.json --apply --root /path/to/consumer
```

Example request:
```json
{"schemaVersion":"1.0","operation":"feature-flags.register","operationVersion":"1.0.0","input":{"target":"flags.json","key":"dashboard.redesign","enabled":false}}
```

The target must be an existing UTF-8 JSON array of flag definitions already consumed by the application's FlagStore. Preview does not modify files. Apply reproduces the reviewed plan and checks hashes. A successful patch does not prove runtime wiring. Do not run concurrent editors during apply. The cooperative lock is not a security sandbox or crash recovery mechanism. Never use feature flags as authorization.

Run `pnpm registry:test` for operation tests. Current limitations: repository-local discovery, restricted schema validation, existing file replacements only, no AST integration, no installed-package discovery, no MCP.

## Development workflow plans

For the installed CLI, publishing smoke tests, and extension approval, see the [AI-assisted development workflow guide](../../docs/ai-development-workflows.md).

Start with the [brief template](../../.accelerator/briefs/template.md). The first pilot plans discovery for [one Workbranch component](../../.accelerator/briefs/workbranch-component.md).

```sh
node tools/operations/cli.mjs workflow plan .accelerator/workflows/workbranch-component.yaml --root apps/project-tree
```

The command returns a JSON plan with the workflow digest, dependency order, resolved operation versions, and required inputs. It validates configuration without invoking handlers.

A workflow contains `schemaVersion: '1.0'`, an `id`, a `version`, and one or more `steps`. Each step names an exact `operation` and `operationVersion`. Optional fields include `mode` (defaults to preview), `dependsOn`, literal `input`, and `bindings`. Each binding maps an input field to `{ step, output }`, where the producer is a direct dependency and the output is a required field in its operation contract. Producer and consumer validation schemas must match. The planner rejects apply mode, cycles, unknown versions and steps, missing required inputs, and incompatible bindings. It reports the first error as a structured diagnostic.

The existing durable workflow runner compiles sequential stages, including parallel groups, and wires each stage to the preceding stage's result. The pilot contract allows branches to depend directly on named earlier steps. A stage adapter would impose barriers between unrelated branches and change those dependencies. The local coordinator preserves the declared graph and dispatches through the existing operation executor.

### Run and resume the pilot

Use the same YAML and project root for every invocation of a run. Supply a UUID if you need the run ID before the first command finishes, or use the ID returned by the run command.

```sh
workflow=.accelerator/workflows/workbranch-component.yaml
root=apps/project-tree
run_id=$(node -p 'crypto.randomUUID()')
node tools/operations/cli.mjs workflow run "$workflow" "$run_id" --root "$root"
node tools/operations/cli.mjs workflow inspect "$run_id" --root "$root"
node tools/operations/cli.mjs workflow evidence "$run_id" confirm-component --root "$root"
node tools/operations/cli.mjs workflow resume "$run_id" "$workflow" --root "$root"
```

The runner executes project inspection, source discovery, source selection, and explicitly authorized [project checks](../../.accelerator/workflows/workbranch-verify.yaml). It passes typed outputs to downstream steps, runs up to four ready steps in parallel, and stops dependent work when a step fails. Use `watch` for additional project-relative UTF-8 files whose content should invalidate saved evidence. The pilot watches the Angular component, its template, and the dependency lockfile. Resume reruns affected steps when watched inputs, the source revision, operation observations, or upstream evidence change. A changed YAML digest requires a new run.

Evidence is stored under the target project's ignored `.accelerator/runs/` directory. Each completed attempt records its operation and workflow provenance, status, diagnostics codes, input and output digests, and validated output. The run saves operation data and omits raw command logs and literal inputs. The CLI reports a busy run while its writer is active and recovers a stale same-host lock on resume. Retain the run directory and worktree when handing off to another session. Remove old run directories when their evidence is no longer needed.

The Workbranch discovery workflow confirms the source scope and the verification workflow runs the app checks. The brief records the component edit and the keyboard and narrow viewport checks.
