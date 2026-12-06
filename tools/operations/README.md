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

Start with the [brief template](../../.accelerator/briefs/template.md). The first pilot plans discovery for [one Workbranch component](../../.accelerator/briefs/workbranch-component.md).

```sh
node tools/operations/cli.mjs workflow plan .accelerator/workflows/workbranch-component.yaml --root apps/project-tree
```

The command returns a JSON plan with the workflow digest, dependency order, resolved operation versions, and required inputs. It validates configuration without invoking handlers. Run state, execution, and resume belong to the next implementation phase.

A workflow contains `schemaVersion: '1.0'`, an `id`, a `version`, and one or more `steps`. Each step names an exact `operation` and `operationVersion`. Optional fields include `mode` (defaults to preview), `dependsOn`, literal `input`, and `bindings`. Each binding maps an input field to `{ step, output }`, where the producer is a direct dependency and the output is a required field in its operation contract. Producer and consumer validation schemas must match. The planner rejects apply mode, cycles, unknown versions and steps, missing required inputs, and incompatible bindings. It reports the first error as a structured diagnostic.

The existing durable workflow runner compiles sequential stages, including parallel groups, and wires each stage to the preceding stage's result. The pilot contract allows branches to depend directly on named earlier steps. A stage adapter would impose barriers between unrelated branches and change those dependencies. The next phase can use a local coordinator for this graph while continuing to dispatch through the existing operation executor.
