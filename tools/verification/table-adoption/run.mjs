import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const repo = join(import.meta.dirname, "../../..");
const directory = mkdtempSync(join(tmpdir(), "accelerate-table-adoption-"));
const playwright = JSON.parse(readFileSync(join(repo, "packages/design-mcp/package.json"), "utf8")).devDependencies["playwright-core"];
function run(command, args, cwd = directory, capture = false) {
  return execFileSync(command, args, { cwd, stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit", encoding: "utf8" });
}

try {
  for (const entry of ["legacy", "migrated", "smoke.mjs"]) {
    cpSync(join(import.meta.dirname, entry), join(directory, entry), { recursive: true });
  }
  run("npm", ["install", "--no-audit", "--no-fund", "esbuild@0.25.12", "typescript@5.8.3",
    "react@18.3.1", "react-dom@18.3.1", "@types/react@18", "@types/react-dom@18",
    "@angular/core@19.2", "@angular/common@19.2", "@angular/compiler@19.2",
    "@angular/compiler-cli@19.2", "@angular/platform-browser@19.2", "rxjs@7.8.2", "zone.js@0.15.1",
    "playwright-core@" + playwright]);
  for (const family of ["ui", "react", "angular", "tooling"]) {
    const archive = run("npm", ["pack", "--ignore-scripts", "--silent", "--pack-destination", directory], join(repo, "packages", family), true).trim();
    const destination = join(directory, "node_modules", "@acceleratorsdk", family);
    mkdirSync(destination, { recursive: true });
    run("tar", ["-xzf", archive, "--strip-components=1", "-C", destination]);
  }
  run(process.execPath, ["smoke.mjs"]);
} finally {
  rmSync(directory, { recursive: true, force: true });
}
