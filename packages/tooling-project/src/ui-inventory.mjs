import { lstat, readFile, realpath } from "node:fs/promises";
import path from "node:path";
import ts from "typescript";
import { findNodes, parseSource } from "@accelerate/tooling-ast";
import { discoverSourceFiles, inspectSourceLayout } from "./index.mjs";

const sdkImports = new Set(["@acceleratorsdk/react/components", "@accelerate/react/components"]);
const grids = new Map([
  ["@mui/x-data-grid", ["DataGrid"]], ["ag-grid-react", ["AgGridReact"]],
  ["antd", ["Table"]], ["@tanstack/react-table", ["useReactTable"]],
  ["@progress/kendo-react-grid", ["Grid"]], ["@angular/material/table", ["MatTable"]],
]);
const sdkTables = new Set(["ManagedDataTable", "ServerDataTable", "Table", "DataTable"]);
const angularSdk = new Set(["acc-data-table", "acc-server-data-table"]);
const sortEvidence = /\b(?:sort|order by|asc(?:ending)?|desc(?:ending)?|sort(?:By|Order|Direction|Field)|aria-sort|matSort)\b/i;
const filterEvidence = /\b(?:filter|search|filter(?:By|Text|Value|Query))\b/i;
const codeFile = /\.[cm]?[jt]sx?$/;
const validScope = /^(?:[\w-][\w.-]*\/)*[\w-][\w.-]*$/;
const compare = (a, b) => a.localeCompare(b, "en");

function property(node, key) {
  return node.properties.find(value => ts.isPropertyAssignment(value) && value.name.getText().replace(/["']/g, "") === key)?.initializer;
}

function importsOf(ast) {
  const imports = new Map();
  for (const statement of ast.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
    const module = statement.moduleSpecifier.text;
    const clause = statement.importClause;
    if (clause?.isTypeOnly) continue;
    if (clause?.name) imports.set(clause.name.text, { module, symbol: "default" });
    if (clause?.namedBindings && ts.isNamedImports(clause.namedBindings)) {
      for (const entry of clause.namedBindings.elements) {
        if (!entry.isTypeOnly) imports.set(entry.name.text, { module, symbol: (entry.propertyName ?? entry.name).text });
      }
    }
    if (clause?.namedBindings && ts.isNamespaceImport(clause.namedBindings)) {
      imports.set(clause.namedBindings.name.text, { module, symbol: "*" });
    }
  }
  return imports;
}

function resolveImport(imports, tag) {
  const [name, member] = tag.split(".");
  const source = imports.get(name);
  return member && source?.symbol === "*" ? { module: source.module, symbol: member } : member ? undefined : source;
}

function tableKind(tag, source) {
  if (source && sdkImports.has(source.module) && sdkTables.has(source.symbol)) return "accelerator";
  if (source && grids.get(source.module)?.includes(source.symbol)) return "grid";
  return tag === "table" ? "html" : undefined;
}

function reportCandidate(framework, location, kind, tag, context, headers, source) {
  const capabilities = [];
  if (sortEvidence.test(context)) capabilities.push("sort");
  if (filterEvidence.test(context)) capabilities.push("filter");
  return {
    framework, ...location, kind, tag, headers,
    evidence: [kind === "html" ? "native table" : tag, ...(source ? [source.module] : []), ...capabilities],
    capabilities,
    recommendation: kind === "accelerator" || kind === "shared-wrapper" ? null
      : kind === "grid" || capabilities.length ? "Data Table" : "Table",
    review: kind === "grid" ? ["Check server queries, editing, grouping, and other grid-specific behavior."] : [],
  };
}

function location(file, text, offset) {
  const lines = text.slice(0, offset).split(/\r?\n/);
  return { path: file, line: lines.length, column: lines.at(-1).length + 1 };
}

function markupCandidates(text, file, source, anchor, selectorWrappers, findings) {
  const tags = /<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script\s*>|<\/?[\w-]+(?:\s+(?:"[^"]*"|'[^']*'|[^"'<>])*)?\s*\/?>/gi;
  for (const match of text.matchAll(tags)) {
    const tag = /^<([\w-]+)/.exec(match[0])?.[1]?.toLowerCase();
    if (!tag || tag === "script") continue;
    const sdk = angularSdk.has(tag) || /\baccTable\b/.test(match[0]);
    const wrapper = selectorWrappers.has(tag);
    const grid = ["ag-grid-angular", "kendo-grid", "mat-table", "p-table"].includes(tag)
      || /\bmat-table\b/.test(match[0]);
    const kind = sdk ? "accelerator" : wrapper ? "shared-wrapper" : grid ? "grid" : tag === "table" ? "html" : undefined;
    if (!kind) continue;
    const start = match.index;
    const next = text.slice(start + match[0].length);
    const close = new RegExp("</" + tag + "\\s*>", "i").exec(next);
    const body = close ? next.slice(0, close.index) : "";
    const headers = [...body.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/gi)]
      .map(header => header[1].replace(/<[^>]+>/g, "").trim()).filter(Boolean);
    // An external sort control is evidence only when this template contains one native table.
    const context = kind === "html" && (text.match(/<table\b/gi) ?? []).length === 1 ? text : match[0] + body;
    findings.push(reportCandidate("angular", location(file, source, anchor + start), kind, tag, context, headers));
  }
}

export async function inventoryUi(projectRoot, scope) {
  const root = await realpath(projectRoot);
  if (scope && !validScope.test(scope)) throw new Error("Scope must be a project-relative file or directory");
  const layout = await inspectSourceLayout(root);
  const explicit = scope && /\.(?:[cm]?[jt]sx?|html)$/.test(scope) ? scope : undefined;
  const roots = scope && !explicit ? [scope] : layout.roots.length ? layout.roots : ["src"];
  const discovery = await discoverSourceFiles(root, { roots });
  const files = [...new Set([...discovery.files, ...(explicit && codeFile.test(explicit) ? [explicit] : [])])].sort(compare);
  const diagnostics = [...discovery.diagnostics];
  const selected = file => !scope || (explicit ? file === explicit : file.startsWith(scope + "/"));
  const findings = [];
  const templates = new Map();
  const sources = new Map();
  const selectorWrappers = new Set();

  async function read(file) {
    const target = path.join(root, file);
    try {
      const info = await lstat(target);
      if (!validScope.test(file) || !info.isFile() || info.size > 1024 * 1024 || await realpath(target) !== target) {
        throw new Error("Unsafe source file");
      }
      return await readFile(target, "utf8");
    } catch {
      diagnostics.push({ path: file, code: "SOURCE_UNREADABLE_OR_OUT_OF_SCOPE" });
      return undefined;
    }
  }

  for (const file of files) {
    const text = await read(file);
    if (text === undefined) continue;
    const { ast, diagnostics: parseDiagnostics } = parseSource(file, text);
    const imports = importsOf(ast);
    sources.set(file, { text, ast, imports });
    if (parseDiagnostics.length) diagnostics.push({ path: file, code: "SOURCE_PARSE_ERROR" });
    for (const node of findNodes(ast, node => ts.isCallExpression(node) && node.arguments.length > 0)) {
      const decorator = resolveImport(imports, node.expression.getText(ast));
      const metadata = node.arguments[0];
      if (decorator?.module !== "@angular/core" || decorator.symbol !== "Component" || !ts.isObjectLiteralExpression(metadata)) continue;
      const selector = property(metadata, "selector");
      const inline = property(metadata, "template");
      const external = property(metadata, "templateUrl");
      if (inline && ts.isStringLiteralLike(inline)) {
        const offset = inline.getStart(ast) + 1;
        templates.set(file + ":" + offset, { file, owner: file, markup: inline.getText(ast).slice(1, -1), text, offset, selector });
      } else if (external && ts.isStringLiteralLike(external)) {
        const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), external.text));
        if (!validScope.test(target) || !target.endsWith(".html")) {
          diagnostics.push({ path: file, code: "UNRESOLVED_TEMPLATE" });
          continue;
        }
        const markup = await read(target);
        if (markup !== undefined) templates.set(target, { file: target, owner: file, markup, text: markup, offset: 0, selector });
      } else if (inline || external) {
        diagnostics.push({ path: file, code: "UNRESOLVED_TEMPLATE" });
      }
    }
  }

  if (explicit?.endsWith(".html") && !templates.has(explicit)) {
    const markup = await read(explicit);
    if (markup !== undefined) templates.set(explicit, { file: explicit, owner: explicit, markup, text: markup, offset: 0 });
  }
  for (const template of templates.values()) {
    if (template.selector && ts.isStringLiteralLike(template.selector) && /<acc-(?:server-)?data-table\b/.test(template.markup)) {
      selectorWrappers.add(template.selector.text);
    }
  }
  for (const template of templates.values()) {
    if (selected(template.file) || selected(template.owner)) {
      markupCandidates(template.markup, template.file, template.text, template.offset, selectorWrappers, findings);
    }
  }

  function wrapper(source, file) {
    if (!source?.module.startsWith(".")) return false;
    const base = path.posix.join(path.posix.dirname(file), source.module).replace(/\.[cm]?[jt]sx?$/, "");
    const target = [base + ".tsx", base + ".jsx", base + ".ts", base + "/index.tsx"].find(name => sources.has(name));
    const component = sources.get(target);
    if (!component) return false;
    const declarations = findNodes(component.ast, node => ts.isFunctionDeclaration(node) || ts.isVariableDeclaration(node));
    return declarations.some(node => {
      const name = node.name?.getText(component.ast);
      if (name !== source.symbol) return false;
      return findNodes(node, node => ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)).some(node => {
        const tag = node.tagName.getText(component.ast);
        return tableKind(tag, resolveImport(component.imports, tag)) === "accelerator";
      });
    });
  }

  for (const [file, { text, ast, imports }] of sources) {
    if (!selected(file) || !/\.[jt]sx$/.test(file)) continue;
    const tables = findNodes(ast, node => ts.isJsxElement(node) && node.openingElement.tagName.getText(ast) === "table");
    for (const node of findNodes(ast, node => ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) || ts.isCallExpression(node))) {
      const tag = ts.isCallExpression(node) ? node.expression.getText(ast)
        : (ts.isJsxElement(node) ? node.openingElement : node).tagName.getText(ast);
      const source = resolveImport(imports, tag);
      let kind = tableKind(tag, source);
      if (ts.isCallExpression(node) && source?.symbol !== "useReactTable") continue;
      if (!kind && wrapper(source, file)) kind = "shared-wrapper";
      if (!kind) continue;
      const headers = findNodes(node, child => ts.isJsxElement(child) && child.openingElement.tagName.getText(ast) === "th")
        .map(child => child.children.map(part => part.getText(ast)).join("").trim()).filter(Boolean);
      let context = node.getText(ast);
      if (kind === "html" && tables.length === 1) {
        let owner = node.parent;
        while (owner && !ts.isFunctionLike(owner)) owner = owner.parent;
        context = owner?.getText(ast) ?? context;
      }
      findings.push(reportCandidate("react", location(file, text, node.getStart(ast)), kind, tag, context, headers, source));
    }
  }

  findings.sort((a, b) => compare(a.path, b.path) || a.line - b.line || a.column - b.column);
  diagnostics.sort((a, b) => compare(a.path, b.path) || compare(a.code, b.code));
  const groups = new Map();
  for (const candidate of findings) {
    if (candidate.recommendation !== "Data Table" || !candidate.headers.length || !candidate.capabilities.length) continue;
    const key = JSON.stringify([candidate.framework, candidate.headers.length, candidate.capabilities]);
    const group = groups.get(key) ?? [];
    group.push(candidate);
    groups.set(key, group);
  }
  const consolidationCandidates = [...groups.values()].filter(group => new Set(group.map(item => item.path)).size > 1)
    .map(group => ({
      framework: group[0].framework, recommendation: "Data Table",
      evidence: ["same visible column count", "same detected controls"],
      locations: group.map(({ path, line, column }) => ({ path, line, column })),
      review: "Confirm equivalent column meaning, server queries, permissions, and row actions.",
    }));
  return { schemaVersion: 1, scope: scope ?? ".", coverage: "static", diagnostics, findings, consolidationCandidates };
}
