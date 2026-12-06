import { execFileSync } from "node:child_process";
import { packageClosure } from "./consumer-dependencies.mjs";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
  const version = JSON.parse(readFileSync(join(angularPackage, "package.json"), "utf8")).version;
  if (source === "packed") {
    for (const name of packageClosure("@acceleratorsdk/angular")) {
      const packagePath = join(root, "packages", name.split("/")[1]);
      const [archive] = JSON.parse(execFileSync("npm", [
        "pack", "--json", "--ignore-scripts", "--pack-destination", directory,
      ], { cwd: packagePath, encoding: "utf8" }));
      manifest.dependencies[name] = `file:${join(directory, archive.filename)}`;
    }
  } else {
    manifest.dependencies["@acceleratorsdk/angular"] = version;
  }
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
  run("npm", ["install", "--no-audit", "--no-fund", "--strict-peer-deps"], app);
  run("npm", ["ls", "@acceleratorsdk/angular", "@angular/core", "@angular/common", "@angular/compiler", "@angular/compiler-cli", "@angular/cli", "typescript"], app);
  writeFileSync(join(app, "src/main.ts"), `
import { Component, inject } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { AccButton, AccFieldControl, AccFormField, AccMetricCard, AccCalendar, AccCheckbox, AccDialog, AccDialogTrigger, AccDialogClose, AccChartPlot, AccDataTable } from '@acceleratorsdk/angular/components';
import { bootstrapApplication } from '@angular/platform-browser';
import { AuthCanDirective, AuthorizationService, provideAuthorization } from '@acceleratorsdk/angular/authorization';
import { injectLogger, provideLogging } from '@acceleratorsdk/angular/logging';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [AuthCanDirective, ReactiveFormsModule, AccButton, AccFieldControl, AccFormField, AccMetricCard, AccCalendar, AccCheckbox, AccDialog, AccDialogTrigger, AccDialogClose, AccChartPlot, AccDataTable],
  template: \`
    <main class="acc-theme">
      <span *authCan="'documents.read'">Authorized</span>
      <dl accMetricCard label="Work items" [value]="42" description="Open items"></dl>
      <div accCalendar data-value="2026-12-04" (valueChange)="selected = $event"></div>
      <button accDialogTrigger aria-controls="settings">Settings</button>
      <dialog accDialog id="settings" aria-label="Settings">
        <label><input accCheckbox checked> Enabled</label>
        <button accDialogClose>Close</button>
      </dialog>
      <acc-data-table caption="Items" [columns]="['Name']" [rows]="[['A']]" />
      <acc-chart-plot [options]="{ label: 'Counts', categories: ['A'], series: [{ label: 'Total', values: [1] }] }" />
      <form>
        <acc-form-field controlId="query" label="Search"
          description="Enter a name" [error]="query.invalid ? 'Required' : undefined">
          <input accFieldControl [formControl]="query" required>
        </acc-form-field>
        <button accButton variant="secondary">Cancel</button>
        <button accButton type="submit">Search</button>
      </form>
    </main>
  \`
})
class App {
  selected = "";
  readonly query = new FormControl('', { nonNullable: true, validators: Validators.required });
  readonly auth = inject(AuthorizationService);
  readonly logger = injectLogger('consumer');
}

bootstrapApplication(App, {
  providers: [
    provideAuthorization({ loader: async () => ({ userId: 'demo', roles: ['reader'], permissions: ['documents.read'] }) }),
    provideLogging({ service: 'consumer' })
  ]
}).catch(console.error);
`);
  writeFileSync(join(app, "src/styles.css"), '@import "@acceleratorsdk/ui/theme.css";\n');
  run("npm", ["run", "build", "--", "--configuration", "production"], app);
  console.log(`Angular ${angularVersion} ${source} consumer production build succeeded`);
} finally {
  rmSync(directory, { recursive: true, force: true });
}
