import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright-core";

const cwd = process.cwd();
const require = createRequire(path.join(cwd, "package.json"));
const toolingRoot = path.join(cwd, "node_modules/@acceleratorsdk/tooling");
const toolingManifest = JSON.parse(await readFile(path.join(toolingRoot, "package.json"), "utf8"));
const inventory = path.join(toolingRoot, toolingManifest.bin["accelerate-ui-inventory"]);
function scan(root, ...args) {
  return JSON.parse(execFileSync(inventory, ["--root", root, "--json", ...args], { encoding: "utf8" }));
}

const legacy = scan("legacy");
assert.deepEqual(legacy, scan("legacy"), "JSON is stable");
assert.deepEqual(legacy.consolidationCandidates.map(group => group.framework), ["angular", "react"]);
assert.ok(legacy.findings.some(item => item.path === "src/summary.tsx" && item.recommendation === "Table"));
assert.ok(legacy.findings.some(item => item.tag === "QueueGrid" && item.kind === "grid" && item.review.length));
assert.equal(scan("legacy", "--scope", "src/my-work.tsx").findings.length, 1);
assert.ok(legacy.findings.some(item => item.path === "src/team-queue.html" && item.line === 2));
const migrated = scan("migrated");
assert.equal(migrated.findings.filter(item => item.kind === "shared-wrapper").length, 4);
assert.equal(migrated.consolidationCandidates.length, 0);

const angularConfig = {
  compilerOptions: {
    target: "ES2022", module: "ESNext", moduleResolution: "Bundler", strict: true,
    experimentalDecorators: true, skipLibCheck: true, outDir: ".angular",
  },
  angularCompilerOptions: { strictTemplates: true },
  files: ["migrated/src/angular.ts"],
};
await writeFile("angular.fixture.json", JSON.stringify(angularConfig));
execFileSync(path.join(cwd, "node_modules/.bin/ngc"), ["-p", "angular.fixture.json"], { stdio: "inherit" });
execFileSync(path.join(cwd, "node_modules/.bin/tsc"), [
  "--noEmit", "--strict", "--skipLibCheck", "--target", "ES2022", "--module", "ESNext",
  "--moduleResolution", "Bundler", "--jsx", "react-jsx", "migrated/src/react.tsx",
], { stdio: "inherit" });
await Promise.all([
  build({ entryPoints: ["migrated/src/react.tsx"], bundle: true, jsx: "automatic", outfile: ".browser/react.js" }),
  build({ entryPoints: [".angular/angular.js"], bundle: true, outfile: ".browser/angular.js" }),
]);
const assets = Object.fromEntries(await Promise.all(["react", "angular"].map(async name =>
  ["/" + name + ".js", await readFile(".browser/" + name + ".js")],
)));
assets["/theme.css"] = await readFile(require.resolve("@acceleratorsdk/ui/theme.css"));
assets["/table.css"] = await readFile(require.resolve("@acceleratorsdk/ui/data-table.css"));

const items = Array.from({ length: 12 }, (_, index) => ({
  id: String(index), owner: index < 6 ? "alice" : "bob",
  title: index === 5 ? "Aardvark personal" : index === 11 ? "Aardvark team" : "Work " + index,
  status: index % 2 ? "Open" : "In progress",
}));
const requests = [];
let failNext = false;
const server = createServer((req, res) => {
  const { pathname, searchParams: params } = new URL(req.url, "http://localhost");
  const respond = (status, body, header = "application/json") => {
    res.writeHead(status, { "content-type": header });
    res.end(body);
  };
  if (Object.hasOwn(assets, pathname)) return respond(200, assets[pathname], pathname.endsWith(".css") ? "text/css" : "text/javascript");
  if (pathname.startsWith("/api/")) {
    if (req.headers.cookie !== "session=alice") return respond(403, "{}");
    const view = pathname.slice(5);
    if (!["my-work", "team-queue"].includes(view)) return respond(404, "{}");
    requests.push({ view, query: Object.fromEntries(params) });
    if (failNext) { failNext = false; return respond(503, "{}"); }
    const page = Number(params.get("page"));
    const size = Number(params.get("size"));
    const query = params.get("filter")?.toLowerCase() ?? "";
    const sort = params.get("sort");
    const direction = params.get("direction") === "desc" ? -1 : 1;
    if (sort && !["title", "status"].includes(sort)) return respond(400, "{}");
    const matches = items.filter(item => (view === "team-queue" || item.owner === "alice")
      && item.title.toLowerCase().includes(query));
    if (sort) matches.sort((a, b) => direction * a[sort].localeCompare(b[sort]));
    return respond(200, JSON.stringify({ rows: matches.slice(page * size, (page + 1) * size), total: matches.length }));
  }
  if (/^\/items\/\d+$/.test(pathname)) return respond(200, "<h1>Work item " + pathname.split("/").at(-1) + "</h1>", "text/html");
  const route = /^\/(react|angular)\/(my-work|team-queue)$/.exec(pathname);
  if (!route) return respond(404, "{}");
  return respond(200, '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<link rel="stylesheet" href="/theme.css"><link rel="stylesheet" href="/table.css">' +
    '<div class="acc-theme"><div id="app"></div><demo-root></demo-root></div><script src="/' + route[1] + '.js"></script>', "text/html");
});

await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const base = "http://127.0.0.1:" + server.address().port;
try {
  assert.equal((await fetch(base + "/api/team-queue?page=0&size=2")).status, 403);
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  try {
    for (const framework of ["react", "angular"]) {
      const context = await browser.newContext({ viewport: { width: 375, height: 820 } });
      await context.addCookies([{ name: "session", value: "alice", url: base }]);
      try {
        for (const [view, total] of [["my-work", 6], ["team-queue", 12]]) {
          const page = await context.newPage();
          const errors = [];
          page.on("pageerror", error => errors.push(error.message));
          await page.goto(base + "/" + framework + "/" + view);
          await page.getByText(total + " results", { exact: true }).waitFor();
          assert.equal(await page.getByRole("rowheader").count(), 2);
          await page.getByRole("button", { name: "Next page" }).click();
          await page.getByText("Page 2 of " + total / 2).waitFor();
          await page.getByRole("button", { name: "Sort", exact: true }).press("Enter");
          await page.getByLabel("Sort field").selectOption("title");
          await page.getByRole("rowheader").first().getByText(/^Aardvark/).waitFor();
          await page.getByLabel("Sort field").press("Escape");
          assert.equal(await page.evaluate(() => document.activeElement.textContent), "Sort");

          // Verify a filter independently reaches a record originally beyond page one.
          await page.getByRole("button", { name: "Filter", exact: true }).click();
          await page.getByLabel("Filter rows").fill(view === "my-work" ? "Aardvark personal" : "Aardvark team");
          await page.getByText("1 result", { exact: true }).waitFor();
          assert.equal(await page.getByRole("rowheader").count(), 1);
          const matched = view === "my-work" ? "Aardvark personal" : "Aardvark team";
          await page.getByRole("link", { name: matched }).waitFor();
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);

          failNext = true;
          await page.getByLabel("Filter rows").fill("no matching items");
          await page.getByRole("button", { name: "Retry" }).click();
          await page.getByText("No matching rows.", { exact: true }).waitFor();
          assert.equal(requests.at(-1).query.filter, "no matching items");
          await page.getByLabel("Filter rows").fill(matched);
          await page.getByRole("link", { name: matched }).click();
          await page.getByRole("heading", { name: "Work item " + (view === "my-work" ? "5" : "11") }).waitFor();
          assert.deepEqual(errors, []);
          await page.close();
          console.log(framework + " " + view + " passed");
        }
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
} finally {
  await new Promise(resolve => server.close(resolve));
}
