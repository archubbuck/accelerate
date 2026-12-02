import assert from "node:assert/strict";
import { readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";

const { dependencies } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
for (const name of Object.keys(dependencies).filter(name => name.startsWith("@accelerate/"))) {
  const directory = resolve("node_modules", name);
  const manifest = JSON.parse(readFileSync(resolve(directory, "package.json"), "utf8"));
  assert.equal(manifest.version, dependencies[name]);
  assert.equal(realpathSync(directory), directory, name + " must be installed in the demo");
  console.log(`${name}@${manifest.version} installed`);
}
const { DataTable, MetricCard } = await import("@accelerate/react/components");
assert.equal(typeof DataTable, "function");
assert.equal(typeof MetricCard, "function");
const theme = readFileSync(new URL(import.meta.resolve("@accelerate/ui/theme.css")), "utf8");
assert.ok(theme.includes(".acc-table"));
assert.ok(theme.includes(".acc-metric"));
