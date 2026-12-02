import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "../..");
const readJson = path => JSON.parse(readFileSync(join(root, path), "utf8"));
const { families } = readJson("registry/consolidation.json");

export function packageClosure(name, result = new Set()) {
  if (result.has(name)) return result;
  result.add(name);
  const id = name.split("/")[1];
  const manifest = readJson(`packages/${id}/package.json`);
  for (const dependency of Object.keys(manifest.dependencies ?? {})) {
    if (Object.hasOwn(families, dependency)) packageClosure(dependency, result);
  }
  return result;
}
