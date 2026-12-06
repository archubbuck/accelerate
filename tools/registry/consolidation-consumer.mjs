import { build } from "esbuild";
import { packageClosure } from "./consumer-dependencies.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dirname, "../..");
const catalogSource = JSON.parse(
  readFileSync(join(root, "registry/consolidation.json"), "utf8"),
);
const families = Object.keys(catalogSource.families);
const directory = mkdtempSync(join(tmpdir(), "accelerate-consolidation-"));
const npmJson = (args, cwd) =>
  JSON.parse(execFileSync("npm", args, { cwd, encoding: "utf8" }));
const run = (command, args) =>
  execFileSync(command, args, { cwd: directory, stdio: "inherit" });

try {
  const archives = new Map(
    families.map((name) => {
      const id = name.split("/")[1];
      const [archive] = npmJson(
        ["pack", "--json", "--ignore-scripts", "--pack-destination", directory],
        join(root, "packages", id),
      );
      assert.ok(archive.files.some(({ path }) => path === "README.md"));
      console.log(
        `${archive.name}: ${archive.size} bytes packed, ${archive.unpackedSize} unpacked`,
      );
      return [name, join(directory, archive.filename)];
    }),
  );
  writeFileSync(
    join(directory, "package.json"),
    '{"private":true,"type":"module"}\n',
  );
  const install = (...packages) =>
    run("npm", [
      "install",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      "--registry=https://registry.npmjs.org",
      ...packages,
    ]);
  install(
    archives.get("@acceleratorsdk/sdk"),
    ...Array.from(packageClosure("@acceleratorsdk/http"), (name) => archives.get(name)),
  );
  await build({
    absWorkingDir: directory,
    stdin: {
      contents: 'export { createHttpClient } from "@acceleratorsdk/http/client";',
      resolveDir: directory,
    },
    bundle: true,
    platform: "browser",
    format: "esm",
    write: false,
  });
  const installed = npmJson(["ls", "--all", "--json"], directory).dependencies;
  const names = new Set();
  function collect(dependencies) {
    for (const [name, item] of Object.entries(dependencies ?? {})) {
      if (item.version) names.add(name);
      collect(item.dependencies);
    }
  }
  collect(installed);
  for (const name of [
    "pg",
    "redis",
    "ioredis",
    "react",
    "@angular/core",
    ...Object.keys(catalogSource.migrations),
  ]) {
    assert.ok(
      !names.has(name),
      "Unexpected dependency in the HTTP consumer: " + name,
    );
  }
  install(
    ...archives.values(),
    "react@19",
    "react-dom@19",
    "@types/react@19",
    "@angular/core@19",
    "@angular/common@19",
    "@angular/compiler@19",
    "rxjs@7",
    "@opentelemetry/api@1",
    "@opentelemetry/api-logs@0.200",
    "pg@8",
    "@types/pg@8",
  );
  const uiBundle = await build({
    absWorkingDir: directory,
    stdin: {
      contents: 'import "@acceleratorsdk/ui/theme.css"; import "@acceleratorsdk/ui/data-table.css"; export { createDataTable } from "@acceleratorsdk/ui/data-table"; export { AppShell, DataTable, DetailList, MetricCard, PageHeader } from "@acceleratorsdk/react/components";',
      resolveDir: directory,
    },
    bundle: true,
    platform: "browser",
    format: "esm",
    outdir: directory,
    write: false,
  });
  const bundledTheme = uiBundle.outputFiles.find(file => file.path.endsWith(".css"));
  for (const cssClass of [".acc-theme", ".acc-table", ".acc-data-table-toolbar", ".acc-calendar", ".acc-tab-list", ".acc-detail-list", ".acc-metric"]) {
    assert.ok(bundledTheme?.text.includes(cssClass), "Missing style for " + cssClass);
  }
  writeFileSync(
    join(directory, "smoke.mjs"),
    `
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  AppShell, Button, Calendar, Checkbox, DataTable, DetailList, Dialog, FormField, InlineNotice, MetricCard, PageHeader, SectionCard,
} from "@acceleratorsdk/react/components";
import { catalog } from "@acceleratorsdk/sdk";
import "@angular/compiler";
import * as angularComponents from "@acceleratorsdk/angular/components";
import * as reactComponents from "@acceleratorsdk/react/components";
import { componentParts } from "@acceleratorsdk/ui/components";
import { createHttpClient, HttpStatusError, composeMiddleware } from "@acceleratorsdk/http";
import * as client from "@acceleratorsdk/http/client";
import { createNodeHttpHandler } from "@acceleratorsdk/http/node";
import { executeResilient } from "@acceleratorsdk/http/resilience";
import { createRateLimiter } from "@acceleratorsdk/http/rate-limit";
import { createMemoryQuotaStore } from "@acceleratorsdk/http/rate-limit/memory";
import { createPostgresQuotaStore } from "@acceleratorsdk/http/rate-limit/postgres";
import { createRedisQuotaStore } from "@acceleratorsdk/http/rate-limit/redis";
import { OpenApiBuilder } from "@acceleratorsdk/http/openapi";
import { createStreamingConnection } from "@acceleratorsdk/http/streaming";
import { createMemoryStreamingPair } from "@acceleratorsdk/http/streaming/memory";
import { createWebSocketStreamingTransport } from "@acceleratorsdk/http/streaming/websocket";
import { createStateMachine, createMemoryStateMachineStore } from "@acceleratorsdk/core/state-machine";
import { preview } from "./node_modules/@acceleratorsdk/http/dist/operations/rate-limit-core/preview.mjs";
import { discoverPackageOperations, validatePackageOperations } from "@acceleratorsdk/tooling/registry";
import { readFileSync } from "node:fs";

const sample = renderToStaticMarkup(h("div", { className: "acc-theme" },
  h(AppShell, {
    brand: h("a", { href: "/" }, "AccessLab"),
    links: [{ href: "/permissions", label: "Permissions", current: "page" }],
    account: h("a", { href: "/account" }, "Account"),
  },
  h(PageHeader, { title: "Permissions" }),
  h(SectionCard, { "aria-label": "Find a permission" },
    h(FormField, { id: "query", label: "Permission", description: "Use a name", error: "Required" }),
    h(Button, null, "Clear"),
    h(InlineNotice, { tone: "error" }, "Request failed")))));
assert.ok(sample.includes("<h1>Permissions</h1>"));
assert.match(sample, /aria-current="page"/);
assert.match(sample, /aria-describedby="query-description query-error"/);
assert.match(sample, /aria-invalid="true"/);
assert.match(sample, /type="button"[^>]*>Clear/);
assert.match(sample, /role="alert"[^>]*>Request failed/);
for (const [name, part] of Object.entries(componentParts)) {
  assert.ok(reactComponents[name], "Missing React component part " + name);
  assert.ok(angularComponents["Acc" + name], "Missing Angular component part " + name);
  const rendered = renderToStaticMarkup(h(reactComponents[name]));
  assert.ok(rendered.startsWith("<" + part.tag), "Unexpected React element for " + name);
  assert.ok(rendered.includes('class="' + part.className + '"'), "Missing theme class for " + name);
}
assert.ok(reactComponents.ManagedDataTable && angularComponents.AccDataTable);
assert.ok(reactComponents.ChartPlot && angularComponents.AccChartPlot);
const catalogMarkup = renderToStaticMarkup(h("main", null,
  h(Calendar, { "data-value": "2026-12-04" }),
  h(Checkbox, { id: "enabled", defaultChecked: true }),
  h(Dialog, { "aria-label": "Settings" })));
assert.match(catalogMarkup, /data-value="2026-12-04" class="acc-calendar"/);
assert.match(catalogMarkup, /<input type="checkbox" id="enabled"/);
assert.match(catalogMarkup, /<dialog aria-label="Settings" class="acc-dialog"/);
const skipTarget = sample.match(/class="acc-skip-link" href="#([^"]+)"/)?.[1];
assert.ok(skipTarget && sample.includes('id="' + skipTarget + '"'));

const permissionMatrix = renderToStaticMarkup(h(DataTable, {
  caption: "Effective permissions", hideCaption: true,
},
h("thead", null, h("tr", null, h("th", { scope: "col" }, "Permission"), h("th", { scope: "col" }, "Access"))),
h("tbody", null, h("tr", null, h("th", { scope: "row" }, "documents.read"), h("td", null, "Allowed")))));
assert.match(permissionMatrix, /role="region" aria-label="Effective permissions" tabindex="0"/);
assert.ok(permissionMatrix.includes('<caption class="acc-table-caption-hidden">Effective permissions</caption>'));
assert.ok(permissionMatrix.includes('<th scope="row">documents.read</th><td>Allowed</td>'));

const closes = renderToStaticMarkup(h(DataTable, { caption: "Daily closing prices" },
  h("tbody", null, h("tr", null, h("th", { scope: "row" }, "2026-12-01"),
    h("td", { "data-align": "end" }, "$100.00")))));
assert.ok(closes.includes("<caption>Daily closing prices</caption>"));
assert.ok(closes.includes('<td data-align="end">$100.00</td>'));
for (const [kind, role] of [["loading", "status"], ["empty", "status"], ["error", "alert"]]) {
  const state = renderToStaticMarkup(h(DataTable, {
    caption: "Daily closing prices", state: { kind, message: "Price history update" },
  }));
  assert.ok(state.includes('role="' + role + '"'));
  assert.ok(state.includes("Price history update"));
  assert.ok(!state.includes("<table"));
}
const summary = renderToStaticMarkup(h("section", null,
  h(MetricCard, { label: "Available cash", value: "$100.00", description: "Practice balance" }),
  h(DetailList, { items: [{ id: "latest", label: "Latest close", value: "$99.00" }] })));
assert.ok(summary.includes('<dt>Available cash</dt><dd><div class="acc-metric-value">$100.00</div>'));
assert.ok(summary.includes('<div class="acc-description">Practice balance</div>'));
assert.ok(summary.includes('<dt>Latest close</dt><dd>$99.00</dd>'));

assert.equal(HttpStatusError, client.HttpStatusError);
const [streamClient, streamServer] = createMemoryStreamingPair();
const feed = createStreamingConnection(async () => streamClient, {
  subscriptions: [{ id: "demo", after: 0 }],
  parse: value => value,
});
const pending = feed.messages.next();
assert.equal(JSON.parse(await streamServer.receive(new AbortController().signal)).after, 0);
streamServer.send(JSON.stringify({ type: "message", subscription: "demo", sequence: 1, data: "ready" }));
assert.equal((await pending).value.data, "ready");
feed.close();
await feed.messages.return();
assert.equal(typeof createWebSocketStreamingTransport, "function");
const machine = createStateMachine({
  initial: "open",
  states: { open: { transitions: [{ on: "close", to: "closed" }] }, closed: { terminal: true } },
}, createMemoryStateMachineStore());
await machine.start("ticket", {});
assert.equal((await machine.send("ticket", { type: "close" })).snapshot.state, "closed");
assert.equal(Object.keys(catalog.families).length, 14);
for (const [name, entry] of Object.entries(catalog.entrypoints)) {
  const manifest = JSON.parse(readFileSync(new URL("./node_modules/" + name + "/package.json", import.meta.url), "utf8"));
  assert.equal(entry.version, manifest.version);
  assert.deepEqual(entry.imports, Object.keys(manifest.exports).map(path => name + path.slice(1)).sort());
  for (const specifier of entry.imports) {
    assert.equal(catalog.imports[specifier.replace("@acceleratorsdk/", "@accelerate/")], specifier);
    readFileSync(new URL(import.meta.resolve(specifier)));
  }
}
const discovery = await discoverPackageOperations(process.cwd(), Object.keys(catalog.families));
assert.deepEqual(discovery.diagnostics, []);
assert.equal(discovery.packages.filter(item => item.status === "declared").length, 3);
for (const name of Object.keys(catalog.families)) {
  await import(name);
  const manifestUrl = new URL("./node_modules/" + name + "/package.json", import.meta.url);
  const manifest = JSON.parse(readFileSync(manifestUrl, "utf8"));
  if (!manifest.accelerate?.operations) continue;
  const operations = JSON.parse(readFileSync(new URL(manifest.accelerate.operations, manifestUrl), "utf8"));
  assert.deepEqual(validatePackageOperations(operations, manifest), []);
  for (const operation of operations.operations) {
    assert.equal(typeof (await import(new URL(operation.handler, manifestUrl).href))[operation.exportName], "function");
  }
}
for (const [source, target] of Object.entries(catalog.imports)) {
  const sourcePackage = source.split("/").slice(0, 2).join("/");
  if (!Object.hasOwn(catalog.migrations, sourcePackage)) continue;
  if (target.endsWith(".json")) await import(target, { with: { type: "json" } });
  else await import(target);
}
assert.equal(typeof createPostgresQuotaStore, "function");
assert.equal(typeof createRedisQuotaStore, "function");
assert.equal(new OpenApiBuilder("Smoke", "1").build().openapi, "3.1.0");
assert.equal(await executeResilient(async () => "ok"), "ok");
const rule = { scope: "test", algorithm: "fixed-window", limit: 1, periodMs: 60000 };
const limiter = createRateLimiter(createMemoryQuotaStore());
assert.equal((await limiter.consume({ partition: "test", rules: [rule] })).allowed, true);
assert.equal((await limiter.consume({ partition: "test", rules: [rule] })).allowed, false);
const quota = await preview({ input: { rules: [rule], times: [0, 0] } });
assert.deepEqual(quota.data.decisions.map(({ allowed }) => allowed), [true, false]);
const server = createServer(createNodeHttpHandler(async (request) => ({
  status: 200, headers: {}, body: { url: request.url },
})));
server.listen(0, "127.0.0.1");
await once(server, "listening");
try {
  const transport = composeMiddleware(createHttpClient({
    baseUrl: "http://127.0.0.1:" + server.address().port,
  }), [async (request, next) => next({ ...request, url: "/rewritten" })]);
  assert.deepEqual((await transport.send({ method: "GET", url: "/original" })).body, { url: "/rewritten" });
} finally {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}
`,
  );
  run(process.execPath, ["smoke.mjs"]);
  writeFileSync(
    join(directory, "admin-capability-consumer.mjs"),
    readFileSync(join(import.meta.dirname, "admin-capability-consumer.mjs")),
  );
  run(process.execPath, ["--test", "admin-capability-consumer.mjs"]);
  run(process.execPath, ["node_modules/.bin/create-accelerate", "--help"]);
  const cli = "node_modules/.bin/create-accelerate";
  const scaffold = JSON.parse(execFileSync(process.execPath, [
    cli, "scope-migration", "--packages", "config,config-react", "--dry-run",
  ], { cwd: directory, encoding: "utf8" }));
  const scaffoldDependencies = JSON.parse(scaffold.files["package.json"]).dependencies;
  assert.ok(scaffoldDependencies["@acceleratorsdk/config"]);
  assert.ok(scaffoldDependencies["@acceleratorsdk/react"]);
  assert.ok(Object.keys(scaffoldDependencies).every(name => !name.startsWith("@accelerate/")));
  writeFileSync(
    join(directory, "types.mts"),
    `
import { catalog } from "@acceleratorsdk/sdk";
import { createHttpClient, type HttpTransport } from "@acceleratorsdk/http";
import { executeResilient } from "@acceleratorsdk/http/resilience";
import { createRateLimiter } from "@acceleratorsdk/http/rate-limit";
import { createMemoryQuotaStore } from "@acceleratorsdk/http/rate-limit/memory";
const client: HttpTransport = createHttpClient();
const preview: Promise<number> = executeResilient(async () => 1);
const limiter = createRateLimiter(createMemoryQuotaStore());
import { createPostgresDatabase } from "@acceleratorsdk/data/postgres";
import { createMemoryEventBus } from "@acceleratorsdk/messaging/events/memory";
import { createLogger } from "@acceleratorsdk/observability/logging";
import { definePermissions } from "@acceleratorsdk/identity/authorization";
import { durationMs } from "@acceleratorsdk/core/time";
import { defineConfig } from "@acceleratorsdk/config/config";
import { createStore } from "@acceleratorsdk/ui/state";
import * as react from "@acceleratorsdk/react/authorization";
import { AppShell, type AppShellProps } from "@acceleratorsdk/react/components";
const shellProps: AppShellProps = { brand: "AccessLab", links: [], children: null };
import * as angular from "@acceleratorsdk/angular/authorization";
import { renderPrompt } from "@acceleratorsdk/ai/prompts";
import { assertDefined } from "@acceleratorsdk/testing/core";
import { parseSource } from "@acceleratorsdk/tooling/ast";
void [catalog, client, preview, limiter, createPostgresDatabase, createMemoryEventBus,
  createLogger, definePermissions, durationMs, defineConfig, createStore,
  react, angular, renderPrompt, assertDefined, parseSource, AppShell, shellProps];
`,
  );
  run(process.execPath, [
    join(root, "node_modules/typescript/bin/tsc"),
    "--noEmit",
    "--strict",
    "--target",
    "ES2022",
    "--module",
    "NodeNext",
    "types.mts",
  ]);
} finally {
  rmSync(directory, { recursive: true, force: true });
}
