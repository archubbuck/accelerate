import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { packageClosure } from "./consumer-dependencies.mjs";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dirname, "../..");
const [angularVersion, source = "packed"] = process.argv.slice(2);
if (!["21.2.0", "22.0.0"].includes(angularVersion) || !["packed", "npm"].includes(source)) {
  throw new Error("Usage: node tools/registry/angular-consumer.mjs <21.2.0|22.0.0> [packed|npm]");
}

const directory = mkdtempSync(join(tmpdir(), "accelerate-angular-"));
const run = (command, args, cwd = directory) =>
  execFileSync(command, args, { cwd, stdio: "inherit" });
try {
  console.log(`Node ${process.version}`);
  run("npm", ["--version"]);
  const cli = join(directory, "cli");
  mkdirSync(cli);
  writeFileSync(join(cli, "package.json"), '{"private":true}\n');
  run("npm", ["install", "--no-audit", "--no-fund", "--strict-peer-deps", `@angular/cli@${angularVersion}`], cli);
  run(process.execPath, [
    join(cli, "node_modules/@angular/cli/bin/ng.js"), "new", "consumer",
    "--defaults", "--skip-git", "--skip-install", "--style=css", "--routing=false",
    "--standalone=true", "--package-manager=npm",
  ]);
  const app = join(directory, "consumer");
  const manifestPath = join(app, "package.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  for (const dependencies of [manifest.dependencies, manifest.devDependencies]) {
    for (const name of Object.keys(dependencies)) {
      if (name.startsWith("@angular/")) dependencies[name] = angularVersion;
    }
  }
  const angularPackage = join(root, "packages/angular");
  const toolingPackage = join(root, "packages/tooling");
  const version = (path) => JSON.parse(readFileSync(join(path, "package.json"), "utf8")).version;
  if (source === "packed") {
    for (const name of new Set([...packageClosure("@accelerate/angular"), ...packageClosure("@accelerate/tooling")])) {
      const packagePath = join(root, "packages", name.split("/")[1]);
      const [archive] = JSON.parse(execFileSync("npm", [
        "pack", "--json", "--ignore-scripts", "--pack-destination", directory,
      ], { cwd: packagePath, encoding: "utf8" }));
      const dependencies = name === "@accelerate/tooling" ? manifest.devDependencies : manifest.dependencies;
      dependencies[name] = `file:${join(directory, archive.filename)}`;
    }
  } else {
    manifest.dependencies["@accelerate/angular"] = version(angularPackage);
    manifest.dependencies["@accelerate/ui"] = version(join(root, "packages/ui"));
    manifest.devDependencies["@accelerate/tooling"] = version(toolingPackage);
  }
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
  run("npm", ["install", "--no-audit", "--no-fund", "--strict-peer-deps"], app);
  run("npm", ["ls", "@accelerate/angular", "@angular/core", "@angular/common", "@angular/compiler", "@angular/compiler-cli", "@angular/cli", "typescript"], app);
  cpSync(join(import.meta.dirname, "fixtures/angular-schedule"), join(app, "src/schedule"), { recursive: true });
  writeFileSync(join(app, "src/styles.css"), '@import "@accelerate/ui/theme.css";\n');
  writeFileSync(join(app, "src/main.ts"), `
import { Component, inject } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { AuthCanDirective, AuthorizationService, provideAuthorization } from '@accelerate/angular/authorization';
import { injectLogger, provideLogging } from '@accelerate/angular/logging';
import { SchedulePage, SCHEDULE_CLIENT } from './schedule/schedule-page';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [AuthCanDirective, SchedulePage],
  template: \`<span *authCan="'documents.read'">Authorized</span><app-schedule-page />\`
})
class App {
  readonly auth = inject(AuthorizationService);
  readonly logger = injectLogger('consumer');
}

bootstrapApplication(App, {
  providers: [
    provideAuthorization({ loader: async () => ({ userId: 'demo', roles: ['reader'], permissions: ['documents.read'] }) }),
    provideLogging({ service: 'consumer' }),
    { provide: SCHEDULE_CLIENT, useValue: {
      async list() {
        return { entries: [{ scheduleId: 'schedule-1', label: 'Schedule 1' }], totalCount: 1 };
      }
    } }
  ]
}).catch(console.error);
`);
  run("npm", ["run", "build", "--", "--configuration", "production"], app);
  run("npm", ["test", "--", "--watch=false", "--include=src/schedule/schedule-page.spec.ts"], app);
  verifyMigration(app);
  run("npm", ["run", "build", "--", "--configuration", "production"], app);
  console.log(`Angular ${angularVersion} ${source} standalone and migrated NgModule production builds succeeded`);
} finally {
  rmSync(directory, { recursive: true, force: true });
}

function verifyMigration(app) {
  const entry = join(app, "src/main.ts");
  const legacyEntry = `
import { Component, inject, NgModule } from '@angular/core';
import { BrowserModule, platformBrowser } from '@angular/platform-browser';
import { AuthCanDirective, AuthorizationService, provideAuthorization } from '@accelerate/authorization-angular';
import { injectLogger, provideLogging } from '@accelerate/logging-angular';

@Component({
  selector: 'app-root',
  standalone: false,
  template: \`<span *authCan="'documents.read'">Authorized</span>\`
})
class App {
  readonly auth = inject(AuthorizationService);
  readonly logger = injectLogger('consumer');
}

@NgModule({
  declarations: [App],
  imports: [BrowserModule, AuthCanDirective],
  providers: [
    provideAuthorization({ loader: async () => ({ userId: 'demo', roles: ['reader'], permissions: ['documents.read'] }) }),
    provideLogging({ service: 'consumer' })
  ],
  bootstrap: [App]
})
class AppModule {}

platformBrowser().bootstrapModule(AppModule).catch(console.error);
`;
  writeFileSync(entry, legacyEntry);

  // Keep migration-only cases outside the Angular CLI build graph.
  mkdirSync(join(app, "migration-fixture"));
  const fixturePath = join(app, "migration-fixture/check.ts");
  const fixture = `// Keep @accelerate/logging-angular in this comment.
export { createLogger } from "@accelerate/logging-core";
type Logger = import('@accelerate/logging-core').Logger;
const lazy = () => import(\`@accelerate/logging-angular\`);
const legacy = require('@accelerate/logging-angular');
const deep = import('@accelerate/logging-angular/private');
const text = '@accelerate/logging-angular';
`;
  writeFileSync(fixturePath, fixture);
  const migrate = (...args) => JSON.parse(execFileSync("npm", [
    "exec", "--offline", "--", "accelerate-migrate", ...args,
  ], { cwd: app, encoding: "utf8" }));

  const preview = migrate("src", "migration-fixture");
  assert.equal(preview.status, "preview");
  assert.equal(preview.references.length, 5);
  assert.equal(preview.manualReview.length, 2);
  assert.deepEqual(preview.packages, ["@accelerate/angular", "@accelerate/observability"]);
  assert.equal(readFileSync(entry, "utf8"), legacyEntry);
  assert.equal(readFileSync(fixturePath, "utf8"), fixture);
  const siblingPath = join(app, "migration-fixture/sibling.ts");
  const sibling = "export { provideLogging } from '@accelerate/logging-angular';\n";
  writeFileSync(siblingPath, sibling);
  const scopedPreview = migrate("migration-fixture/check.ts");
  assert.equal(scopedPreview.filesScanned, 1);
  assert.equal(scopedPreview.references.length, 3);
  assert.equal(readFileSync(fixturePath, "utf8"), fixture);

  const scopedApply = migrate("migration-fixture/check.ts", "--apply");
  assert.equal(scopedApply.status, "success");
  assert.equal(scopedApply.filesScanned, 1);
  assert.equal(readFileSync(siblingPath, "utf8"), sibling);
  assert.equal(readFileSync(entry, "utf8"), legacyEntry);
  assert.equal(migrate("src", "--apply").status, "success");
  assert.equal(readFileSync(entry, "utf8"), legacyEntry
    .replace("@accelerate/authorization-angular", "@accelerate/angular/authorization")
    .replace("@accelerate/logging-angular", "@accelerate/angular/logging"));
  assert.equal(readFileSync(fixturePath, "utf8"), fixture
    .replaceAll("@accelerate/logging-core", "@accelerate/observability/logging")
    .replace("import(\`@accelerate/logging-angular\`)", "import(\`@accelerate/angular/logging\`)"));
  const repeat = migrate("src", "migration-fixture/check.ts", "--apply");
  assert.equal(repeat.status, "no-op");
  assert.equal(repeat.manualReview.length, 2);
}
