# AI-assisted development workflows

Use Node.js 24 and `accelerator-workflow` from `@acceleratorsdk/tooling` 0.2.0 or later. For a checkout of Accelerator, the equivalent entry point is `node tools/operations/cli.mjs workflow`. The CLI works with a developer, a coding agent, or CI. It runs locally and uses no Swamp runtime, service, or packages.

```sh
npm install --save-dev @acceleratorsdk/tooling@^0.2.0
```

## Start with a brief

Copy the [brief template](../.accelerator/briefs/template.md) and name the project root, one feature, candidate source files, and acceptance checks. Preserve the project's source of truth for data and permissions. For UI work, use the [Design MCP](design-mcp.md) or [UI component catalog](ui-components.md) to choose the SDK component and map its callbacks to existing behavior. Record any adapter or newly introduced dependency in the brief before editing.

The [workflow schema](../.accelerator/workflow.schema.json) covers the YAML shape. The CLI additionally checks registered versions, dependency cycles, and producer and consumer contracts. See the [Workbranch discovery](../.accelerator/workflows/workbranch-component.yaml) and [verification](../.accelerator/workflows/workbranch-verify.yaml) workflows for complete examples.

```sh
npx accelerator-workflow list
npx accelerator-workflow describe project.source-files --json
npx accelerator-workflow plan .accelerator/workflow.yaml
run_id=$(node -p 'crypto.randomUUID()')
npx accelerator-workflow run .accelerator/workflow.yaml "$run_id"
npx accelerator-workflow inspect "$run_id"
npx accelerator-workflow evidence "$run_id" select --json
npx accelerator-workflow resume "$run_id" .accelerator/workflow.yaml
```

Run from the target project or pass `--root`. Include `--json` to consume structured results. Confirm the selected source scope in the evidence, review the brief, and make the edits through your coding agent or editor. Check the diff against the brief before verifying and handing it off.

## Run named checks

`project.check@1.0.0` accepts `test`, `build`, or `typecheck` in verify mode. Use `--allow-checks` to authorize the specified npm scripts in a project you trust. The runner records the check outcome and keeps the subprocess output out of evidence. Run a failed script directly to see its full diagnostics. Project scripts run again when you resume. Declare dependency edges between scripts that share generated files. Successful inspection steps reuse evidence when their recorded inputs still match.

Keep credentials in your existing provider or CI secret store. The bundled operations and example extension use no credentials. A future credentialed operation can use the SDK's provider abstraction to resolve a secret at execution time. Give check scripts only the credentials they require through the project's normal tooling.

Keep the same workflow file, worktree and ignored `.accelerator/runs/` directory when handing off a run. Record its ID, reviewed scope, diff, checks and open decisions in the brief. Remove closed runs from local storage when the team no longer needs them. Share selected evidence only through the project's approved artifact channel.

## Approve an installed extension

The [sample package](examples/workflow-extension/) produces a summary from a bound source selection. Pack it with `npm pack` and install the archive as a dev dependency in the consumer project. Inspect installed metadata and the handler digest before execution.

```sh
npx accelerator-workflow extension inspect @acceleratorsdk/workflow-example 1.0.0 \
  example.summarize-source 1.0.0 --json
```

Review the manifest and code. Save the response's `data` object as a local approval file and set `allowExecution` to `true` only after review. Pass `--approval FILE` when planning, executing, or resuming a workflow that uses the extension. Approval pins the package and operation versions, handler export and path, and the handler and manifest digests. Extension handlers run as trusted local code in the CLI process. The command supports one explicit approval per invocation.

## Consumer verification

`node tools/registry/workflow-consumer.mjs` packs the built tooling package and installs it in isolated Angular and React projects. The Angular project comes from `create-accelerate`. The React project starts with a native button and adopts the SDK Button for the same callback. Both use the installed workflow CLI to run checks and resume. The React fixture exercises approval, runs the sample extension, and checks the resulting evidence. Both inspect the installed dependency tree for Swamp packages.
