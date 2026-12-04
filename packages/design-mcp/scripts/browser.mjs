import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createHttpServer } from "../dist/http.js";
import { Catalog, digest } from "../dist/catalog.js";
import { bundlePrototype } from "../dist/prototype.js";

const folder = resolve(process.env.ACCELERATE_MCP_EVIDENCE_DIR ?? "coverage/browser");
await mkdir(folder, { recursive: true });
const fixture = await readFile(new URL("../fixtures/review.html", import.meta.url), "utf8");
const assets = JSON.parse(await readFile(new URL("../fixtures/approved-assets.json", import.meta.url), "utf8"));
const meadowProfile = JSON.parse(await readFile(new URL("../profiles/meadow.json", import.meta.url), "utf8"));
const assetProfile = { ...meadowProfile, id: "meadow-assets", assets: [...meadowProfile.assets, "test-square", "test-font"], fontAsset: "test-font" };
const catalog = new Catalog([assetProfile], assets);
const pins = { sdkVersion: catalog.metadata.sdkVersion, profileVersion: "1.0.0", target: "html", theme: "light" };
async function exportOverHttp() {
  const key = randomBytes(32).toString("base64url");
  const server = createHttpServer({
    catalog, path: "/mcp", allowedHosts: ["127.0.0.1"], allowedOrigins: [],
    credentials: [{ id: "browser-test", hash: Buffer.from(digest(key), "hex"), profileKeys: new Set(["meadow-assets@1.0.0"]) }],
  }).listen(0, "127.0.0.1");
  const client = new Client({ name: "browser-evidence", version: "1.0.0" });
  try {
    await once(server, "listening");
    const url = new URL("http://127.0.0.1:" + server.address().port + "/mcp");
    await client.connect(new StreamableHTTPClientTransport(url, {
      requestInit: { headers: { Authorization: "Bearer " + key } },
    }));
    const args = { ...pins, profileId: "meadow-assets",
      html: fixture.replace("</main>", '<img data-acc-asset="test-square" alt="Purple square"></main>') };
    const validation = await client.callTool({ name: "validate_prototype", arguments: args });
    assert.equal(validation.structuredContent.valid, true, JSON.stringify(validation.structuredContent));
    const bundled = await client.callTool({ name: "bundle_prototype", arguments: args });
    const result = bundled.structuredContent.result;
    assert.equal(result.ok, true, JSON.stringify(result.findings));
    assert.equal(digest(result.html), result.sha256);
    return result;
  } finally {
    await client.close();
    server.close();
    server.closeAllConnections();
    await once(server, "close");
  }
}
const meadow = await exportOverHttp();
assert.equal(meadow.ok, true, JSON.stringify(meadow.findings));
const baselineFixture = fixture.replace(/ aria-expanded="false" aria-controls="review-details" data-acc-toggle="review-details"/, "");
const baseline = bundlePrototype(baselineFixture, catalog.resolve({ ...pins, profileId: "baseline" }, "local"), catalog);
assert.equal(baseline.ok, true, JSON.stringify(baseline.findings));
for (const [name, result] of [["baseline", baseline], ["meadow", meadow]]) {
  await writeFile(join(folder, name + ".html"), result.html);
}
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ["--disable-background-networking", "--disable-component-update"],
});
try {
  console.log("Chromium", browser.version());
  const evidence = [];
  for (const [name, width] of [["meadow", 390], ["meadow", 1280], ["baseline", 1280]]) {
    const context = await browser.newContext({ offline: true, viewport: { width, height: 760 } });
    const page = await context.newPage();
    const external = [];
    const errors = [];
    page.on("request", (request) => { if (!request.url().startsWith("file:") && !request.url().startsWith("data:")) external.push(request.url()); });
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    await page.goto(pathToFileURL(join(folder, name + ".html")).href);
    const metrics = await page.evaluate(() => ({ visible: document.documentElement.clientWidth, full: document.documentElement.scrollWidth }));
    assert.equal(metrics.visible, metrics.full, "No horizontal overflow");
    const button = page.getByRole("button", { name: "Show review details" });
    const expectedColor = name === "meadow" ? "rgb(86, 56, 121)" : "rgb(37, 77, 119)";
    assert.equal(await button.evaluate((node) => getComputedStyle(node).backgroundColor), expectedColor);
    await page.keyboard.press("Tab");
    assert.equal(await page.locator(":focus").getAttribute("id"), "request-name");
    await page.keyboard.type("Sample request");
    assert.equal(await page.getByLabel("Request name").inputValue(), "Sample request");
    await page.keyboard.press("Tab");
    assert.equal(await button.evaluate((node) => node.matches(":focus-visible") && getComputedStyle(node).outlineStyle === "solid"), true);
    if (name === "meadow") {
      const image = page.getByAltText("Purple square");
      assert.equal(await image.evaluate((node) => node.complete && node.naturalWidth === 12), true);
      assert.equal(await page.evaluate(async () => {
        const fonts = await document.fonts.load("16px AccelerateProfileFont", "\uE000");
        return fonts.length === 1 && fonts[0].status === "loaded";
      }), true);
      const panel = page.locator("#review-details");
      assert.equal(await panel.isVisible(), false);
      await page.keyboard.press("Enter");
      assert.equal(await panel.isVisible(), true);
      assert.equal(await button.getAttribute("aria-expanded"), "true");
      await page.screenshot({ path: join(folder, name + "-" + width + ".png") });
      await page.keyboard.press("Space");
      assert.equal(await panel.isVisible(), false);
      assert.equal(await button.getAttribute("aria-expanded"), "false");
    } else {
      await page.screenshot({ path: join(folder, name + "-" + width + ".png") });
    }
    assert.deepEqual(external, []);
    assert.deepEqual(errors, []);
    evidence.push({ profile: name, width, buttonColor: expectedColor, offline: true, externalRequests: external.length });
    await context.close();
  }
  console.log(JSON.stringify(evidence, null, 2));
} finally {
  await browser.close();
}
