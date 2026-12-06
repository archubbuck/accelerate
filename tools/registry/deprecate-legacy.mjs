import { execFileSync, spawnSync } from "node:child_process";
import { loadConsolidation } from "./consolidation.mjs";
import { classifyLookup } from "./release.mjs";

const registry = "--registry=https://registry.npmjs.org";
const catalog = loadConsolidation();
const migrationGuide = "https://www.npmjs.com/package/@acceleratorsdk/sdk";
const messages = Object.entries(catalog.migrations).map(([name, { family }]) => {
  const imports = Object.entries(catalog.imports)
    .filter(([specifier]) => specifier === name || specifier.startsWith(name + "/"))
    .map(([, target]) => target).join(", ");
  return [name, `Consolidated into ${family}. Install ${family} and use ${imports}. Migration guide: ${migrationGuide}`];
});
for (const name of Object.keys(catalog.families)) {
  const oldName = name.replace("@acceleratorsdk/", "@accelerate/");
  messages.push([oldName, `Moved to ${name}. Update your dependency and import scope to @acceleratorsdk. Migration guide: ${migrationGuide}`]);
}

function latest(name) {
  const result = spawnSync("npm", [
    "view", name, "dist-tags.latest", "--json", "--prefer-online", registry,
  ], { encoding: "utf8" });
  if (result.error) throw result.error;
  if (classifyLookup(result.status, result.stdout, result.stderr) === "missing") return null;
  const version = JSON.parse(result.stdout);
  if (typeof version !== "string") throw Error("Expected a latest version for " + name);
  return version;
}

if (process.argv[2] === "--apply") {
  for (const [name, { version }] of Object.entries(catalog.entrypoints)) {
    if (version.includes("-") || latest(name) !== version) {
      throw Error(`Expected stable ${name}@${version} on npm's latest tag before deprecation`);
    }
  }
  const published = messages.filter(([name]) => {
    if (latest(name)) return true;
    console.log("Skipping unpublished package " + name);
    return false;
  });
  for (const [name, message] of published) {
    execFileSync("npm", ["deprecate", name, message, registry], { stdio: "inherit" });
    console.log("Deprecated " + name);
  }
} else {
  console.log(JSON.stringify(Object.fromEntries(messages), null, 2));
}
