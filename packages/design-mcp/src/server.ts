import { McpServer, type CallToolResult } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { approvedAssets, Catalog, conventions, DesignError, identifier, selection, target, theme, version, type Access, type Resolved } from "./catalog.js";
import { patterns } from "./patterns.js";
import { bundlePrototype, coverage, findingSchema, maxHtmlBytes, maxOutputBytes, validatePrototype } from "./prototype.js";

export const instructions = `Start with get_manifest and list_profiles. Use the neutral baseline unless the user explicitly selects a profile.
Pin sdkVersion, profileId, profileVersion, target and theme from get_manifest and reuse them for every subsequent call.
List components, retrieve design tokens, and read each component spec and example before authoring.
For HTML, use reviewed standalone markup, then run validate_prototype and address findings before calling bundle_prototype.
Return the exact bundled HTML as a file when supported, or return the complete HTML verbatim so it can be saved locally.
Verify the exported file outside the authoring host with networking disabled. Report warnings, unresolved requirements and review still needed.
Use the framework-native production mapping for React implementation. Host interface controls and integrations stay outside the prototype.`;

const hash = z.string().regex(/^[a-f0-9]{64}$/);
const provenance = z.strictObject({
  sdkVersion: version, profileId: identifier, profileVersion: version, target, theme,
  profileSha256: hash, themeSha256: hash,
});
const profileSummary = z.strictObject({
  id: identifier, version, sdkVersions: z.array(version), themes: z.array(theme), compatible: z.boolean(),
});
const mapping = z.strictObject({ package: z.string(), exportName: z.string(), version });
const asset = z.strictObject({ id: identifier, source: z.string(), sha256: hash, license: z.string().optional() });
const toolError = z.strictObject({ error: z.strictObject({ code: z.string(), message: z.string() }) });
const componentSummary = z.strictObject({ id: identifier, targets: z.array(target), sha256: hash });

const toolNames = [
  "get_manifest", "list_profiles", "list_components", "get_design_tokens", "get_component_spec",
  "get_component_examples", "validate_prototype", "bundle_prototype",
] as const;

export function buildServer(catalog: Catalog, access: Access, outputLimit = maxOutputBytes) {
  const server = new McpServer({ name: "accelerate-design", version: "0.1.0" }, {
    instructions, maxToolInputElements: 32,
  });
  const resolve = (input: z.infer<z.ZodObject<typeof selection>>) => catalog.resolve(input, access);
  const components = () => patterns.map(({ id }) => ({
    id, targets: [...target.options], sha256: catalog.component(id).sha256,
  }));
  const manifest = (context: Resolved) => ({
    resolved: context.provenance, schemaVersion: catalog.metadata.schemaVersion,
    sdkVersions: [catalog.metadata.sdkVersion], supportedThemes: theme.options.filter((name) => context.profile.themes[name] !== undefined),
    targets: [...target.options], components: components(),
    capabilities: [...toolNames], conventions: [...conventions],
    versions: { ui: catalog.metadata.uiVersion, react: catalog.metadata.reactVersion, angular: catalog.metadata.angularVersion },
    targetNotes: "HTML uses reviewed patterns. React has styled native exports. Angular bindings exist independently and are outside this component catalog.",
    assets: [
      { id: "theme", source: approvedAssets.theme.source, sha256: catalog.themeDigest },
      ...(context.profile.assets.includes("disclosure") && context.provenance.target === "html"
        ? [{ id: "disclosure", source: approvedAssets.disclosure.source, sha256: approvedAssets.disclosure.sha256 }] : []),
      ...Array.from(context.assets.values(), ({ id, mime, sha256, license }) => ({ id, source: mime, sha256, license })),
    ],
    limits: { inputHtmlBytes: maxHtmlBytes, outputHtmlBytes: outputLimit },
  });
  const tokens = (context: Resolved) => ({
    resolved: context.provenance, tokens: context.tokens,
    guidance: "Theme values come from @acceleratorsdk/ui/theme.css with the selected profile overrides. Apply acc-theme to the root and choose data-theme explicitly.",
  });
  const spec = (id: string, context: Resolved) => ({
    resolved: context.provenance, component: catalog.component(id),
    extensions: id === "button" && context.provenance.target === "html" ? context.profile.extensions : [],
  });
  const examples = (id: string, context: Resolved) => ({
    resolved: context.provenance, examples: catalog.examples(id, context),
  });
  function tool<Input extends z.ZodObject, Output extends z.ZodObject>(
    name: typeof toolNames[number], description: string, input: Input, output: Output,
    run: (args: z.output<Input>) => z.input<Output>,
  ) {
    server.registerTool(name, {
      description, inputSchema: input as z.ZodType<Record<string, unknown>>, outputSchema: output,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    }, async (args): Promise<CallToolResult> => {
      try {
        const result: Record<string, unknown> = output.parse(run(input.parse(args)));
        return { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: { ...result } };
      } catch (error) {
        if (!(error instanceof DesignError)) console.error("Accelerate MCP tool failed:", name);
        const result = toolError.parse({ error: {
          code: error instanceof DesignError ? error.code : "INTERNAL",
          message: error instanceof DesignError ? error.message : "The server could not complete the request.",
        } });
        return { isError: true, content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: { ...result } };
      }
    });
  }
  tool("get_manifest", "Discover supported versions, themes, assets, components and authoring conventions.",
    z.strictObject(selection), z.strictObject({
      resolved: provenance, schemaVersion: z.literal(1), sdkVersions: z.array(version),
      supportedThemes: z.array(theme), targets: z.array(target), components: z.array(componentSummary),
      capabilities: z.array(z.enum(toolNames)), conventions: z.array(z.string()), targetNotes: z.string(),
      versions: z.strictObject({ ui: version, react: version, angular: version }), assets: z.array(asset),
      limits: z.strictObject({ inputHtmlBytes: z.number().int(), outputHtmlBytes: z.number().int() }),
    }), (args) => manifest(resolve(args)));
  tool("list_profiles", "List only profiles accessible to this connection, with compatibility.",
    z.strictObject({ sdkVersion: version.optional() }),
    z.strictObject({ sdkVersion: version, profiles: z.array(profileSummary) }),
    ({ sdkVersion = catalog.metadata.sdkVersion }) => ({ sdkVersion, profiles: catalog.list(access, sdkVersion) }));
  tool("list_components", "List the reviewed components for the pinned selection.",
    z.strictObject(selection), z.strictObject({ resolved: provenance, components: z.array(componentSummary) }),
    (args) => ({ resolved: resolve(args).provenance, components: components() }));
  tool("get_design_tokens", "Resolve semantic token names and values for one theme.",
    z.strictObject(selection), z.strictObject({ resolved: provenance, tokens: z.record(z.string(), z.string()), guidance: z.string() }),
    (args) => tokens(resolve(args)));
  const componentInput = z.strictObject({ ...selection, componentId: identifier });
  tool("get_component_spec", "Get a real component API, supported states, production mapping and standalone pattern.",
    componentInput, z.strictObject({
      resolved: provenance, extensions: z.array(z.string()), component: z.strictObject({
        id: identifier, states: z.array(z.string()), guidance: z.string(), production: mapping, sha256: hash,
        api: z.string(), htmlPattern: z.strictObject({ marker: z.string(), tag: z.string() }),
      }),
    }), ({ componentId, ...args }) => spec(componentId, resolve(args)));
  tool("get_component_examples", "Get reviewed examples and required catalog asset IDs for the selected target.",
    componentInput, z.strictObject({ resolved: provenance, examples: z.array(z.strictObject({
      id: identifier, componentId: identifier, code: z.string(), assets: z.array(identifier), sha256: hash,
    })) }), ({ componentId, ...args }) => examples(componentId, resolve(args)));
  const prototypeInput = z.strictObject({ ...selection, html: z.string().min(1).max(maxHtmlBytes) });
  tool("validate_prototype", "Check supplied standalone HTML against the pinned profile and return located static findings.",
    prototypeInput, z.strictObject({
      resolved: provenance, valid: z.boolean(), requiredAssets: z.array(identifier),
      findings: z.array(findingSchema), coverage: z.array(z.string()),
    }), ({ html, ...args }) => {
      const context = resolve(args);
      return { resolved: context.provenance, ...validatePrototype(html, context) };
    });
  tool("bundle_prototype", "Validate HTML and return complete single-file HTML with embedded approved assets and an integrity hash.",
    prototypeInput, z.strictObject({
      resolved: provenance, coverage: z.array(z.string()), result: z.discriminatedUnion("ok", [
        z.strictObject({ ok: z.literal(false), findings: z.array(findingSchema) }),
        z.strictObject({ ok: z.literal(true), html: z.string(), bytes: z.number().int(), sha256: hash, assets: z.array(asset), findings: z.array(findingSchema) }),
      ]),
    }), ({ html, ...args }) => {
      const context = resolve(args);
      return { resolved: context.provenance, result: bundlePrototype(html, context, catalog, outputLimit), coverage };
    });

  function resource(path: string, title: string, content: () => unknown) {
    server.registerResource(path, path, { title, mimeType: "application/json" }, (uri) => ({
      contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(content()) }],
    }));
  }
  for (const profile of catalog.list(access).filter(({ compatible }) => compatible)) {
    for (const name of target.options) {
      for (const selectedTheme of profile.themes) {
        const context = resolve({ profileId: profile.id, profileVersion: profile.version, theme: selectedTheme, target: name });
        const path = `accelerate://catalog/v1/${context.provenance.sdkVersion}/${profile.id}/${profile.version}/${name}/${selectedTheme}`;
        resource(path + "/manifest", "Resolved manifest", () => manifest(context));
        resource(path + "/tokens", "Semantic tokens", () => tokens(context));
        resource(path + "/conventions", "Authoring conventions", () => ({ resolved: context.provenance, conventions, instructions }));
        for (const { id } of patterns) {
          resource(path + "/components/" + id, id + " component", () => spec(id, context));
          resource(path + "/examples/" + id, id + " examples", () => examples(id, context));
        }
      }
    }
  }
  server.registerPrompt("author_prototype", { title: "Author an Accelerate prototype" }, () => ({
    messages: [{ role: "user", content: { type: "text", text: instructions } }],
  }));
  return server;
}
