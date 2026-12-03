#!/usr/bin/env node
import { lstat, readdir, readFile } from "node:fs/promises";
import { join, sep } from "node:path";
import { parseArgs } from "node:util";
import ts from "typescript";
import { applyTextEdits, findNodes, parseSource } from "./modules/tooling-ast/dist/index.mjs";
import { applyReplacements, planReplacement } from "./modules/tooling-patches/dist/index.mjs";

const sourceExtension = /\.[cm]?[jt]sx?$/;
const excludedDirectories = new Set(["node_modules", "dist", "coverage", "out", "out-tsc"]);

function excluded(name) {
  return name.startsWith(".") || excludedDirectories.has(name);
}

async function collectSources(path, files, explicit = true) {
  const info = await lstat(path);
  if (info.isSymbolicLink()) {
    if (explicit) throw new Error(`Symbolic link: ${path}`);
    return;
  }
  if (info.isDirectory()) {
    for (const name of (await readdir(path)).sort()) {
      if (!excluded(name)) await collectSources(join(path, name), files, false);
    }
  } else if (info.isFile() && sourceExtension.test(path)) {
    files.add(path.split(sep).join("/"));
  } else if (explicit) {
    throw new Error(`Expected a TypeScript or JavaScript file, or source directory: ${path}`);
  }
}

function moduleReference(node) {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
    return { specifier: node.moduleSpecifier };
  }
  if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
    return { specifier: node.argument.literal };
  }
  if (ts.isExternalModuleReference(node)) return { specifier: node.expression, manual: true };
  if (ts.isCallExpression(node)) {
    if (node.expression.kind === ts.SyntaxKind.ImportKeyword) return { specifier: node.arguments[0] };
    const callee = node.expression;
    const isRequire = ts.isIdentifier(callee) && callee.text === "require";
    const isRequireResolve = ts.isPropertyAccessExpression(callee) && callee.name.text === "resolve" &&
      ts.isIdentifier(callee.expression) && callee.expression.text === "require";
    if (isRequire || isRequireResolve) {
      return { specifier: node.arguments[0], manual: true };
    }
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { apply: { type: "boolean" }, help: { type: "boolean", short: "h" } },
  });
  if (values.help) {
    console.log("accelerate-migrate [--apply] <source path>...\nPreview legacy Accelerate import changes as JSON. Paths are relative to the current workspace.");
    return;
  }
  if (!positionals.length) throw new Error("Pass at least one source path. Run with --help for usage.");

  const files = new Set();
  for (const path of positionals) {
    const parts = path.split(sep).join("/").replace(/^\.\//, "").replace(/\/$/, "").split("/");
    if (parts.some(part => !part || excluded(part) || /[\\:\x00]/.test(part))) {
      throw new Error(`Expected a relative path inside the workspace: ${path}`);
    }
    for (let index = 1; index < parts.length; index++) {
      const parent = await lstat(parts.slice(0, index).join("/"));
      if (!parent.isDirectory() || parent.isSymbolicLink()) throw new Error(`Unsafe source path: ${path}`);
    }
    await collectSources(parts.join("/"), files);
  }

  const catalog = JSON.parse(await readFile(new URL("./migration-catalog.json", import.meta.url), "utf8"));
  const references = [];
  const manualReview = [];
  const changes = [];
  for (const file of [...files].sort()) {
    const change = await planReplacement(process.cwd(), file, (source) => {
      if (!source.includes("@accelerate/") && !source.includes("\\")) return source;
      const { ast, diagnostics } = parseSource(file, source);
      if (diagnostics.length) {
        manualReview.push({ file, reason: "Source has syntax errors" });
        return source;
      }
      const edits = [];
      const nodes = findNodes(ast, node =>
        ts.isImportDeclaration(node) || ts.isExportDeclaration(node) || ts.isImportTypeNode(node) ||
        ts.isCallExpression(node) || ts.isExternalModuleReference(node));
      for (const node of nodes) {
        const { specifier, manual } = moduleReference(node) ?? {};
        if (!specifier) continue;
        const literal = ts.isStringLiteralLike(specifier);
        const from = literal ? specifier.text : specifier.getText();
        const start = specifier.getStart(ast);
        const line = ast.getLineAndCharacterOfPosition(start).line + 1;
        if (!literal) {
          if (from.includes("@accelerate/")) manualReview.push({ file, line, reason: "Computed module specifier" });
          continue;
        }
        if (!Object.hasOwn(catalog.migrations, from.split("/").slice(0, 2).join("/"))) continue;

        const to = catalog.imports[from];
        if (!to || manual) {
          manualReview.push({ file, line, from, reason: manual ? "CommonJS module reference" : "No catalog mapping" });
          continue;
        }
        references.push({ file, line, from, to });
        const end = specifier.end;
        edits.push({ start, end, expected: source.slice(start, end), text: source[start] + to + source[start] });
      }
      return applyTextEdits(source, edits);
    });
    if (change) changes.push(change);
  }

  let result = { status: values.apply ? "no-op" : "preview" };
  if (values.apply && changes.length) {
    result = await applyReplacements(process.cwd(), changes, { apply: true });
    if (result.status !== "success") process.exitCode = 1;
  }
  console.log(JSON.stringify({
    ...result,
    filesScanned: files.size,
    packages: [...new Set(references.map(({ to }) => to.split("/").slice(0, 2).join("/")))].sort(),
    references,
    manualReview,
  }, null, 2));
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
