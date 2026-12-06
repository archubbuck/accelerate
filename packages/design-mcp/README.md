# Accelerate Design MCP

`@accelerate/design-mcp` is a private workspace application for authoring with Accelerate from VS Code and Glean. It provides a versioned component catalog, profile resolution, prototype validation and standalone HTML bundling. A shared TypeScript resolver and validator drive the CLI and the same eight tools on stdio and Streamable HTTP.

## Build and run locally

Run from the repository root using Node 24 and pnpm 9.15.4. The workspace CI also builds on Node 22.

```sh
corepack enable
pnpm install --no-frozen-lockfile
pnpm --filter @accelerate/design-mcp... build
pnpm --filter @accelerate/design-mcp typecheck
pnpm --filter @accelerate/design-mcp lint
pnpm --filter @accelerate/design-mcp test
pnpm --filter @accelerate/design-mcp exec playwright-core install --with-deps chromium
pnpm --filter @accelerate/design-mcp test:browser
```

Launch stdio with `node packages/design-mcp/dist/cli.js stdio` or `pnpm --filter @accelerate/design-mcp mcp`. Use the direct Node launch in clients because package-manager banners can corrupt stdio. Run `pnpm --filter @accelerate/design-mcp serve` for HTTP after configuring credentials. See the [VS Code setup and Glean operator runbook](../../docs/design-mcp.md).

The CLI accepts a caller-owned HTML file and a JSON selection argument. Its output path is explicit and created exclusively to avoid overwriting a file.

```sh
node packages/design-mcp/dist/cli.js validate packages/design-mcp/fixtures/review.html '{"sdkVersion":"0.2.2","profileId":"meadow","profileVersion":"1.0.0","target":"html","theme":"light"}'
node packages/design-mcp/dist/cli.js bundle packages/design-mcp/fixtures/review.html review.html '{"sdkVersion":"0.2.2","profileId":"meadow","profileVersion":"1.0.0","target":"html","theme":"light"}'
```

## Catalog and profiles

The SDK's existing package catalog supplies the version. This package's catalog builder reads the compiled CSS from the `@acceleratorsdk/ui/theme.css` export and component declarations from `@acceleratorsdk/react/components`. React examples use Button, FormField, InlineNotice, PageHeader and SectionCard. Standalone examples use the corresponding DOM and CSS patterns. The fidelity tests compare those patterns against the actual React output. Accelerate's Angular integrations have no corresponding styled component exports in this revision.

`dist/catalog.json` has schema version 1. Its SDK pin is the metadata version of `@acceleratorsdk/sdk`; the React and UI packages keep independent versions. The generated `dist/profile.schema.json` describes the profile file format. `profiles/baseline.json` and `profiles/meadow.json` ship together. Meadow is fictional. To add a profile, configure `ACCELERATE_MCP_PROFILES_FILE` to an operator-owned JSON array of up to 32 profiles using that schema. Each connection selects a profile explicitly. Use a new version for any published profile change, including changes to examples or supported rules. If more than one version of a profile is available, callers must specify the version.

Resolution applies SDK light or dark tokens, then the explicitly selected profile's overrides. The baseline rule set always applies. Profiles can add the reviewed `require-main-heading` check and opt in to the reviewed `button-disclosure` example and behavior. Assets, extensions and examples are catalog IDs rather than paths or URLs. The schema bounds permissible color overrides and the resolver checks contrast for affected token pairs. Profile versions incompatible with the running catalog are discoverable to authorized callers and fail on selection. Unknown and unauthorized selections use the same error.

The built-in assets are the SDK stylesheet and the reviewed disclosure script. Operators can configure up to eight additional PNG icons or WOFF2 fonts using the generated `dist/assets.schema.json`. Asset records carry a stable ID, media type, license, SHA-256 and base64 bytes. Each file is limited to 16 KiB before encoding. The operator verifies redistribution rights and includes attribution as required by the license. The server checks the supplied media type and hash and only resolves assets allowlisted by the selected profile. Author markup uses `<img data-acc-asset="catalog-id" alt="Description">` for PNG assets. Use a profile's optional `fontAsset` to select a registered font for the standalone target. Both are embedded with provenance. Unconfigured profiles use system fonts. Uploaded user CSS or JavaScript and automatic imports are outside the initial scope. The HTML validator checks an allowlist of markup, token usage, asset and fragment references, accessible names and supported component attributes. It reports static findings with locations and remediation. Browser and human review are still required for assistive technology behavior, accessibility, visual consistency, security and approval.

## MCP contract

`tools/list` returns the canonical JSON input and successful-output schemas for all eight tools. The tools emit structured content and an equivalent JSON text content block for hosts using text-only tool results. Resolution errors use `isError: true` with `{"error":{"code":"…","message":"…"}}`. SDK-level schema and protocol errors follow the MCP SDK's error format. Validation errors are returned as located findings with `valid: false`; bundling a document with such findings returns `result.ok: false`. Findings are capped at 100 and the last item indicates suppression. The server accepts up to 24 KiB of UTF-8 HTML and returns up to 48 KiB of HTML. HTTP also bounds the JSON request envelope. Each target and theme is a closed enum. The manifest and examples identify SHA-256 integrity values.

| Tool | Extra input beyond the selection | Successful result |
| --- | --- | --- |
| `get_manifest` | None | Versions, targets, components, capabilities, conventions, asset integrity and limits |
| `list_profiles` | Only optional `sdkVersion` | Accessible versions, themes and compatibility |
| `list_components` | None | The five supported IDs, target availability and hashes |
| `get_design_tokens` | None | Resolved token values and usage guidance |
| `get_component_spec` | `componentId` | Compiled API declarations, states, guidance, production mapping and permitted extensions |
| `get_component_examples` | `componentId` | Reviewed target examples and required assets |
| `validate_prototype` | `html` | Validity, located findings, coverage and required assets |
| `bundle_prototype` | `html` | HTML bytes and digest on success, embedded asset provenance and findings |

Core symbols live in `src/catalog.ts` and `src/prototype.ts`. `src/server.ts` registers the schemas, handlers, resources and prompt. `src/http.ts` and `src/cli.ts` own the transport and process entry points. Tool inputs can carry HTML by value. No tool reads caller-supplied paths or fetches arbitrary URLs.

Resources live under `accelerate://catalog/v1/{sdkVersion}/{profileId}/{profileVersion}/{target}/{theme}/` at `manifest`, `tokens`, `conventions`, `components/{componentId}` and `examples/{componentId}`. The [portable authoring instructions](config/authoring.md) also ship as the MCP prompt `author_prototype`. All essential content is available through tools.
