import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import ts from "typescript";
import * as z from "zod/v4";
import { adopterAssetSchema } from "../dist/assets.js";
import { profileSchema } from "../dist/catalog.js";
import { patterns } from "../dist/patterns.js";

const source = (file) => new URL(file, import.meta.url);
const read = (file) => readFileSync(source(file), "utf8");
const version = (name) => JSON.parse(read(`../../${name}/package.json`)).version;
const stylesheet = read("../../ui/" + JSON.parse(read("../../ui/package.json")).exports["./theme.css"]);
const exports = JSON.parse(read("../../react/package.json")).exports["./components"];
const declarationPath = `../../react/${exports.types}`;
const declarations = ts.createSourceFile(declarationPath, read(declarationPath), ts.ScriptTarget.Latest, true);
const api = Object.fromEntries(patterns.map(({ exportName, marker }) => {
  const type = declarations.statements.find((node) => ts.isTypeAliasDeclaration(node) && node.name.text === exportName + "Props");
  const fn = declarations.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === exportName);
  for (const node of [type, fn]) {
    assert.ok(node?.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword), "Missing public API for " + exportName);
  }
  assert.ok(stylesheet.includes("." + marker), "Missing SDK CSS for " + marker);
  return [exportName, type.getText() + "\n" + fn.getText()];
}));
const base = JSON.parse(read("../profiles/baseline.json"));
assert.deepEqual(base.sdkVersions, [version("sdk")], "Review the pinned profiles after the SDK version changes");
writeFileSync(source("../dist/catalog.json"), JSON.stringify({
  schemaVersion: 1,
  sdkVersion: version("sdk"),
  uiVersion: version("ui"),
  reactVersion: version("react"),
  angularVersion: version("angular"),
  api,
}));
writeFileSync(source("../dist/theme.css"), stylesheet);
writeFileSync(source("../dist/profile.schema.json"), JSON.stringify(z.toJSONSchema(profileSchema), null, 2) + "\n");
writeFileSync(source("../dist/assets.schema.json"), JSON.stringify(z.toJSONSchema(z.array(adopterAssetSchema).max(8)), null, 2) + "\n");
mkdirSync(source("../dist/profiles"), { recursive: true });
for (const name of ["baseline", "meadow"]) {
  copyFileSync(source(`../profiles/${name}.json`), source(`../dist/profiles/${name}.json`));
}
