import { createHash } from "node:crypto";
import { defaultTreeAdapter, parse, parseFragment, serialize, type DefaultTreeAdapterTypes as Tree } from "parse5";
import * as z from "zod/v4";
import { dataUri, fontFamily, type AdopterAsset } from "./assets.js";
import { approvedAssets, Catalog, DesignError, digest, type Resolved } from "./catalog.js";
import { disclosureAsset, disclosureScript, patterns, themeAsset } from "./patterns.js";

export const maxHtmlBytes = 24 * 1024;
export const maxOutputBytes = 48 * 1024;
export const findingSchema = z.strictObject({
  ruleId: z.string(), severity: z.enum(["error", "warning"]), check: z.literal("static"),
  location: z.strictObject({ line: z.number().int(), column: z.number().int(), offset: z.number().int() }),
  message: z.string(), remediation: z.string(),
});
type Finding = z.infer<typeof findingSchema>;
type Element = Tree.Element;
type Parent = Tree.ParentNode;
type Child = Tree.ChildNode;

const htmlNamespace = "http://www.w3.org/1999/xhtml";
const allowedTags = new Set("html head body title meta main header footer section article aside nav div span p h1 h2 h3 h4 h5 h6 ul ol li dl dt dd strong em small b i u code pre blockquote hr br a button input label details summary img".split(" "));
const globalAttrs = new Set("id class hidden role title lang dir aria-label aria-labelledby aria-describedby aria-controls aria-current".split(" "));
const tagAttrs: Partial<Record<string, readonly string[]>> = {
  meta: ["name", "content", "charset"], body: ["data-theme"],
  a: ["href"], label: ["for"], details: ["open"],
  input: ["type", "name", "value", "placeholder", "disabled", "required", "readonly", "autocomplete", "aria-invalid"],
  button: ["type", "data-variant", "disabled", "aria-expanded", "data-acc-toggle"],
  div: ["data-tone"], img: ["data-acc-asset", "alt"],
};
const idRefs = ["aria-labelledby", "aria-describedby", "aria-controls", "for"];
const knownClasses = new Set([
  ...patterns.map((pattern) => pattern.marker),
  "acc-theme", "acc-description", "acc-actions", "acc-field-input", "acc-field-error", "acc-shell-content",
]);
const attr = (node: Element, name: string) => node.attrs.find((entry) => entry.name === name)?.value;
const classes = (node: Element) => (attr(node, "class") ?? "").split(/\s+/).filter(Boolean);
const isElement = (node: Child | Parent): node is Element => "tagName" in node;
const htmlId = /^[A-Za-z][A-Za-z0-9_.:-]{0,63}$/;
const words = (source: string) => source.trim().split(/\s+/).filter(Boolean);

function isWithin(node: Element, ancestor: Element) {
  let parent = node.parentNode;
  while (parent) {
    if (parent === ancestor) return true;
    parent = isElement(parent) ? parent.parentNode : null;
  }
  return false;
}

function hasText(node: Parent) {
  const stack = [...node.childNodes];
  while (stack.length) {
    const child = stack.pop()!;
    if (child.nodeName === "#text" && "value" in child && child.value.trim()) return true;
    if (isElement(child) && attr(child, "hidden") === undefined) stack.push(...child.childNodes);
  }
  return false;
}

export const coverage = [
  "Checks are static and cover the listed HTML patterns and selected attribute, naming, token, reference and offline rules.",
  "Accessible name computation, contrast in layout, assistive technology, focus order, interaction behavior and visual parity require browser and human review.",
  "Unsupported classes and layouts have no reviewed component mapping.",
];

function analyze(html: string, context: Resolved) {
  if (context.provenance.target !== "html") throw new DesignError("UNSUPPORTED_TARGET", "Validation and bundling require target html.");
  if (Buffer.byteLength(html) > maxHtmlBytes) throw new DesignError("INPUT_TOO_LARGE", "Reduce HTML to 24 KiB UTF-8 or validate separate prototype pages.");
  const findings: Finding[] = [];
  function add(ruleId: string, source: { startLine: number; startCol: number; startOffset: number } | null | undefined,
    message: string, remediation: string, severity: Finding["severity"] = "error") {
    if (findings.length >= 99) {
      if (findings.length === 99) findings.push({
        ruleId: "finding-limit", severity: "error", check: "static",
        location: { line: 1, column: 1, offset: 0 },
        message: "Further findings were suppressed.", remediation: "Fix reported issues and validate again.",
      });
      return;
    }
    findings.push({ ruleId, severity, check: "static", location: {
      line: source?.startLine ?? 1, column: source?.startCol ?? 1, offset: source?.startOffset ?? 0,
    }, message, remediation });
  }
  const document = parse(html, {
    scriptingEnabled: true,
    sourceCodeLocationInfo: true,
    onParseError: (error) => add("invalid-html", error, "HTML parser reported " + error.code, "Correct the document markup."),
  });
  const nodes: Element[] = [];
  const queue: { node: Parent; depth: number }[] = [{ node: document, depth: 0 }];
  while (queue.length) {
    const { node, depth } = queue.pop()!;
    if (depth > 48 || nodes.length >= 2000) {
      add("document-complexity", node.sourceCodeLocation, "Document exceeds the nesting or element limit.", "Reduce nesting or divide the prototype.");
      break;
    }
    if (isElement(node)) nodes.push(node);
    for (const child of [...node.childNodes].reverse()) if (isElement(child)) queue.push({ node: child, depth: depth + 1 });
  }
  const ids = new Map<string, Element>();
  const toggles = new Set<string>();
  const assets = new Set([themeAsset]);
  const images: { node: Element; asset: AdopterAsset }[] = [];
  if (context.font) assets.add(context.font.id);
  const find = (tag: string) => nodes.find((node) => node.tagName === tag);
  const root = find("html");
  const body = find("body");
  const head = find("head");
  const title = find("title");
  const viewport = nodes.some((node) => node.tagName === "meta" && attr(node, "name") === "viewport" &&
    attr(node, "content") === "width=device-width, initial-scale=1");
  if (!root?.sourceCodeLocation || !body?.sourceCodeLocation || !head?.sourceCodeLocation ||
      !/^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/.test(attr(root, "lang") ?? "") || !title || !hasText(title) || !viewport) {
    add("document-metadata", root?.sourceCodeLocation, "Document needs explicit html, head, body, language, title and responsive viewport.",
      'Provide html lang, a title and <meta name="viewport" content="width=device-width, initial-scale=1">.');
  }
  if (!body || !classes(body).includes("acc-theme") || (attr(body, "data-theme") ?? "light") !== context.provenance.theme) {
    add("theme-root", body?.sourceCodeLocation, "Body does not select the resolved theme.", "Set body class=acc-theme and data-theme to the resolved theme.");
  }

  for (const node of nodes) {
    const at = node.sourceCodeLocation;
    if (!allowedTags.has(node.tagName) || node.namespaceURI !== htmlNamespace) {
      add("unsupported-element", at, "Element " + node.tagName + " is outside the approved standalone markup.",
        "Use an approved pattern and report any unsupported functionality.");
    }
    for (const entry of node.attrs) {
      const { name, value } = entry;
      const location = at?.attrs?.[name] ?? at;
      if (/^on|^data-(?:mcp|ai-host|host-bridge|glean|vscode)/i.test(name)) {
        add("prohibited-runtime", location, "Event handlers and AI host bridge attributes are prohibited.", "Remove the handler or host integration.");
      } else if (name === "style") {
        add("token-usage", location, "Inline styles and token overrides are outside the approved patterns.", "Use Accelerate classes and profile token overrides.");
      } else if (entry.namespace || (!globalAttrs.has(name) && !tagAttrs[node.tagName]?.includes(name))) {
        add("unsupported-attribute", location, "Attribute " + name + " is outside the allowlist.", "Remove it or use the reviewed example.");
      } else if (name === "href" && (!value.startsWith("#") || !htmlId.test(value.slice(1)))) {
        add("external-reference", location, "Only in-document fragment links are supported.", "Link to a unique ID within this document.");
      }
    }
    if (node.tagName === "meta") {
      const charset = attr(node, "charset");
      const valid = charset?.toLowerCase() === "utf-8"
        ? node.attrs.length === 1
        : attr(node, "name") === "viewport" && attr(node, "content") === "width=device-width, initial-scale=1" && node.attrs.length === 2;
      if (!valid || node.parentNode !== head) add("unsupported-metadata", at, "Unsupported meta element.", "Use only UTF-8 charset and responsive viewport metadata in head.");
    }
    const id = attr(node, "id");
    if (id !== undefined) {
      if (!htmlId.test(id) || ids.has(id)) add("invalid-id", at, "ID must be unique and use the supported syntax.", "Choose a unique ASCII ID starting with a letter.");
      else ids.set(id, node);
    }
    for (const cls of classes(node)) {
      if (!knownClasses.has(cls)) add("unsupported-pattern", at, "Class " + cls + " has no reviewed standalone mapping.", "Use a catalog example or report the gap.", cls.startsWith("acc-") ? "error" : "warning");
    }
    if (node !== body && (classes(node).includes("acc-theme") || attr(node, "data-theme") !== undefined)) {
      add("theme-root", at, "Theme root belongs on body only.", "Remove nested theme markers.");
    }
    for (const pattern of patterns) {
      if (classes(node).includes(pattern.marker) && node.tagName !== pattern.tag) {
        add("pattern-element", at, pattern.marker + " requires a " + pattern.tag + " element.", "Use the production-mapped example.");
      }
    }
    if (node.tagName === "img") {
      const image = context.assets.get(attr(node, "data-acc-asset") ?? "");
      if (image?.mime !== "image/png" || attr(node, "alt") === undefined) {
        add("unapproved-asset", at, "Image requires an approved profile PNG and explicit alt text.", "Use a catalog asset ID and describe the image, or use empty alt for decoration.");
      } else {
        assets.add(image.id);
        images.push({ node, asset: image });
      }
    }
    if (node.tagName === "button") {
      if (attr(node, "role") !== undefined) add("button-role", at, "Button must retain native semantics.", "Remove the role override.");
      if (attr(node, "type") !== "button") add("button-type", at, "Standalone buttons require type=button.", "Choose type=button and a supported interaction.");
      if (!classes(node).includes("acc-button")) add("unsupported-pattern", at, "Button has no Accelerate marker.", "Use class=acc-button.");
      if (!["primary", "secondary"].includes(attr(node, "data-variant") ?? "primary")) add("button-variant", at, "Unknown button variant.", "Choose primary or secondary.");
    }
    if (classes(node).includes("acc-notice")) {
      const tone = attr(node, "data-tone") ?? "info";
      const role = tone === "error" ? "alert" : "status";
      if (!["info", "success", "warning", "error"].includes(tone) || attr(node, "role") !== role) {
        add("notice-state", at, "Notice tone and role do not match the reviewed example.", "Use alert for errors and status for other supported tones.");
      }
    }
    if (classes(node).includes("acc-page-header") && !node.childNodes.some((child) => isElement(child) &&
      (child.tagName === "h1" || child.childNodes.some((nested) => isElement(nested) && nested.tagName === "h1")))) {
      add("page-heading", at, "Page header has no h1.", "Add a descriptive h1.");
    }
  }
  const hasName = (node: Element) => hasText(node) || !!attr(node, "aria-label")?.trim() ||
    words(attr(node, "aria-labelledby") ?? "").some((id) => ids.has(id) && hasText(ids.get(id)!));
  const labelledInputs = new Set<string>();
  for (const node of nodes.filter(({ tagName }) => tagName === "label")) {
    const target = attr(node, "for");
    if (target && ids.get(target)?.tagName === "input" && hasText(node) && attr(node, "hidden") === undefined) labelledInputs.add(target);
    else add("label-target", node.sourceCodeLocation, "Label needs visible text and an input ID.", "Use label for with the corresponding input id.");
  }
  for (const node of nodes) {
    const at = node.sourceCodeLocation;
    for (const name of idRefs) {
      const value = attr(node, name);
      if (value !== undefined && (!words(value).length || words(value).some((id) => !ids.has(id)))) {
        add("unresolved-reference", at?.attrs?.[name] ?? at, name + " references a missing ID.", "Use an existing unique ID.");
      }
    }
    const href = attr(node, "href");
    if (href?.startsWith("#") && !ids.has(href.slice(1))) add("unresolved-reference", at, "Fragment destination is missing.", "Add the referenced ID.");
    if (["button", "a", "summary"].includes(node.tagName) && !hasName(node)) {
      add("accessible-name", at, node.tagName + " has no statically identifiable name.", "Provide visible text or a valid accessible name.");
    }
    if (node.tagName === "input") {
      const parent = node.parentNode;
      if (!classes(node).includes("acc-field-input") || !parent || !isElement(parent) || !classes(parent).includes("acc-field")) {
        add("field-pattern", at, "Input does not use the reviewed field wrapper.", "Use the FormField example.");
      }
      if (attr(node, "role") !== undefined) add("input-role", at, "Input must retain native semantics.", "Remove the role override.");
      if (!labelledInputs.has(attr(node, "id") ?? "")) add("input-label", at, "Input has no visible associated label.", "Add label for and a matching input ID.");
      if (!["text", "search", "email", "tel", "number"].includes(attr(node, "type") ?? "text")) add("input-type", at, "Unsupported standalone input type.", "Use a reviewed text-like input.");
      if (attr(node, "aria-invalid") === "true" &&
          !words(attr(node, "aria-describedby") ?? "").some((id) => ids.has(id) && classes(ids.get(id)!).includes("acc-field-error") && hasText(ids.get(id)!))) {
        add("input-error", at, "Invalid input has no associated error text.", "Connect visible acc-field-error text through aria-describedby.");
      }
    }
    const toggle = attr(node, "data-acc-toggle");
    if (toggle !== undefined) {
      const panel = ids.get(toggle);
      if (!context.profile.extensions.includes("button-disclosure")) {
        add("profile-extension", at, "The disclosure extension is unavailable for this profile.", "Use details and summary or resolve a profile that supports the extension.");
      } else if (node.tagName !== "button" || !panel || panel.tagName !== "div" || isWithin(node, panel) || toggles.has(toggle) ||
          attr(node, "aria-controls") !== toggle || attr(node, "aria-expanded") !== "false" || attr(panel, "hidden") === undefined) {
        add("disclosure-pattern", at, "Disclosure needs one unique hidden div and matching aria-controls and aria-expanded.", "Use the button-disclosure example with a unique panel ID.");
      } else {
        toggles.add(toggle);
        assets.add(disclosureAsset);
      }
    }
  }
  const main = find("main");
  const headings = nodes.filter((node) => node.tagName === "h1");
  if (context.profile.rules.includes("require-main-heading") &&
      (headings.length !== 1 || !main || !isWithin(headings[0], main) || !hasText(headings[0]))) {
    add("require-main-heading", body?.sourceCodeLocation, "Profile requires a main landmark and exactly one descriptive h1.", "Add main and one visible h1.");
  }
  return { document, head, body, findings, assets: [...assets], images, valid: findings.every(({ severity }) => severity !== "error") };
}

export function validatePrototype(html: string, context: Resolved) {
  const { valid, findings, assets } = analyze(html, context);
  return { valid, findings, requiredAssets: assets, coverage };
}

const cspHash = (source: string) => "'sha256-" + createHash("sha256").update(source).digest("base64") + "'";

export function bundlePrototype(html: string, context: Resolved, catalog: Catalog, maxBytes = maxOutputBytes) {
  const result = analyze(html, context);
  if (!result.valid || !result.head || !result.body) return { ok: false as const, findings: result.findings };
  const selector = `body.acc-theme[data-theme="${context.provenance.theme}"]`;
  const overrides = Object.entries(context.overrides).sort(([a], [b]) => a.localeCompare(b, "en"))
    .map(([name, value]) => `  ${name}: ${value};`).join("\n");
  if (/<\/style|@import|url\s*\(|\\/i.test(catalog.stylesheet)) throw new DesignError("UNAPPROVED_ASSET", "The SDK stylesheet contains unsupported inline constructs.");
  const fontCss = context.font
    ? `@font-face { font-family: ${fontFamily}; src: url("${dataUri(context.font)}") format("woff2"); font-display: swap; }\n` : "";
  const css = catalog.stylesheet + "\nbody.acc-theme { margin: 0; }\nbody.acc-theme img { max-inline-size: 100%; block-size: auto; }\n" +
    fontCss + (overrides ? `${selector} {\n${overrides}\n}\n` : "");
  const script = result.assets.includes(disclosureAsset) ? disclosureScript : "";
  const policy = `default-src 'none'; base-uri 'none'; form-action 'none'; style-src ${cspHash(css)}; script-src ${script ? cspHash(script) : "'none'"}` +
    (result.images.length ? "; img-src data:" : "") + (context.font ? "; font-src data:" : "");
  const head = result.head;
  const body = result.body;
  for (const child of [...head.childNodes]) {
    if (isElement(child) && child.tagName === "meta" && attr(child, "charset") !== undefined) defaultTreeAdapter.detachNode(child);
  }
  const trustedHead = parseFragment(`<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><style>${css}</style>`, {});
  for (const element of [...trustedHead.childNodes].reverse()) {
    defaultTreeAdapter.detachNode(element);
    if (head.childNodes[0]) defaultTreeAdapter.insertBefore(head, element, head.childNodes[0]);
    else defaultTreeAdapter.appendChild(head, element);
  }
  if (attr(body, "data-theme") === undefined) body.attrs.push({ name: "data-theme", value: context.provenance.theme });
  if (script) {
    const element = defaultTreeAdapter.createElement("script", body.namespaceURI, []);
    defaultTreeAdapter.insertText(element, script);
    defaultTreeAdapter.appendChild(body, element);
  }
  for (const { node, asset } of result.images) node.attrs.push({ name: "src", value: dataUri(asset) });
  const output = serialize(result.document);
  const bytes = Buffer.byteLength(output);
  if (bytes > maxBytes) throw new DesignError("OUTPUT_TOO_LARGE", "Split the prototype or run the local bundle CLI with its default output limit.");
  return {
    ok: true as const, html: output, bytes, sha256: digest(output),
    assets: result.assets.map((id) => {
      const approved = context.assets.get(id);
      if (approved) return { id, source: approved.mime, sha256: approved.sha256, license: approved.license };
      return id === themeAsset
        ? { id, source: approvedAssets.theme.source, sha256: digest(css) }
        : { id, source: approvedAssets.disclosure.source, sha256: approvedAssets.disclosure.sha256 };
    }),
    findings: result.findings,
  };
}
