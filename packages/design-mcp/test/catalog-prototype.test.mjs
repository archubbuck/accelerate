import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as native from "@acceleratorsdk/react/components";
import { parseFragment, serialize } from "parse5";
import { describe, expect, it } from "vitest";
import { Catalog, profileSchema } from "../dist/catalog.js";
import { patterns } from "../dist/patterns.js";
import { bundlePrototype, validatePrototype } from "../dist/prototype.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const demo = read("../fixtures/review.html");
const pins = { sdkVersion: "0.2.2", profileId: "meadow", profileVersion: "1.0.0", theme: "light" };
const profile = JSON.parse(read("../profiles/meadow.json"));
const catalog = new Catalog();
const context = catalog.resolve(pins, "local");

describe("Accelerate design catalog fidelity", () => {
  it("ships the built SDK theme and consumes every declared semantic token", () => {
    const css = readFileSync(createRequire(import.meta.url).resolve("@acceleratorsdk/ui/theme.css"), "utf8");
    expect(catalog.stylesheet).toBe(css);
    const names = [...new Set(Array.from(css.matchAll(/(--acc-[a-z-0-9]+):/g), (match) => match[1]))].sort();
    const light = catalog.resolve({}, "local");
    const dark = catalog.resolve({ theme: "dark" }, "local");
    for (const selection of [light, dark]) expect(Object.keys(selection.tokens).sort()).toEqual(names);
    for (const [, token] of css.matchAll(/var\((--acc-[a-z-0-9]+)\)/g)) {
      expect(light.tokens[token]).toBeTruthy();
      expect(dark.tokens[token]).toBeTruthy();
    }
    expect(dark.tokens["--acc-canvas"]).not.toBe(light.tokens["--acc-canvas"]);
    expect(context.tokens["--acc-primary"]).not.toBe(light.tokens["--acc-primary"]);
  });
  it("matches each reviewed HTML pattern to the native React rendering and declaration", () => {
    const fixtures = {
      Button: ["<Button variant=\"secondary\">Review</Button>", { variant: "secondary" }, "Review"],
      FormField: ['<FormField id="query" label="Search" description="Enter a name" type="search" />',
        { id: "query", label: "Search", description: "Enter a name", type: "search" }],
      InlineNotice: ['<InlineNotice tone="success">Changes saved.</InlineNotice>', { tone: "success" }, "Changes saved."],
      PageHeader: ['<PageHeader title="Review" description="Review your details." />', { title: "Review", description: "Review your details." }],
      SectionCard: ['<SectionCard aria-label="Details"><p>Your details go here.</p></SectionCard>',
        { "aria-label": "Details" }, React.createElement("p", null, "Your details go here.")],
    };
    function normalize(markup) {
      const tree = parseFragment(markup);
      const visit = (node) => {
        node.attrs?.sort((a, b) => a.name.localeCompare(b.name));
        node.childNodes?.forEach(visit);
      };
      visit(tree);
      return serialize(tree);
    }
    for (const pattern of patterns) {
      const [tsx, props, children] = fixtures[pattern.exportName];
      expect(catalog.component(pattern.id).api).toContain("function " + pattern.exportName);
      expect(pattern.react).toBe(tsx);
      const actual = renderToStaticMarkup(React.createElement(native[pattern.exportName], props, children));
      expect(normalize(pattern.html)).toBe(normalize(actual));
      const wrapper = demo.replace(/<main class="acc-shell-content">[\s\S]*<\/main>/, '<main><h1>Example</h1>' + pattern.html + '</main>');
      expect(validatePrototype(wrapper, catalog.resolve({}, "local")).findings).toEqual([]);
    }
  });
  it("rejects version mismatches and checks additive profile constraints", () => {
    const profileA = { ...profile, id: "test-a", version: "1.0.1" };
    const profileB = { ...profileA, version: "1.0.2", sdkVersions: ["9.0.0"] };
    const resolver = new Catalog([profileA, profileB]);
    expect(() => resolver.resolve({ sdkVersion: "9.0.0" }, "local")).toThrowError(expect.objectContaining({ code: "UNSUPPORTED_SDK" }));
    expect(() => resolver.resolve({ profileId: "test-a" }, "local")).toThrowError(expect.objectContaining({ code: "PROFILE_VERSION_REQUIRED" }));
    expect(() => resolver.resolve({ profileId: "test-a", profileVersion: "1.0.2" }, "local")).toThrowError(expect.objectContaining({ code: "INCOMPATIBLE_PROFILE" }));
    expect(() => resolver.resolve({ profileId: "missing" }, "local")).toThrowError(expect.objectContaining({ code: "PROFILE_UNAVAILABLE" }));
    const { dark: _dark, ...lightOnly } = profile.themes;
    const single = new Catalog([{ ...profileA, themes: lightOnly }]);
    expect(() => single.resolve({ profileId: "test-a", theme: "dark" }, "local")).toThrowError(expect.objectContaining({ code: "UNSUPPORTED_THEME" }));
    expect(() => new Catalog([{ ...profileA, assets: ["theme"] }])).toThrow("missing asset");
    expect(() => new Catalog([{ ...profileA, themes: { light: { "--acc-primary": "#ffffff" } } }])).toThrow("contrast");
    for (const override of [
      { assets: ["../theme"] }, { examples: ["https://invalid.example"] }, { rules: ["disable-accessibility"] },
      { themes: { light: { "--acc-primary": "url(https://invalid.example)" } } },
    ]) expect(profileSchema.safeParse({ ...profileA, ...override }).success).toBe(false);
  });
});

describe("static validation and packaging", () => {
  it("reports located actionable errors alongside warnings and limitations", () => {
    const broken = demo.replace('for="request-name"', 'for="absent"')
      .replace('aria-describedby="request-help"', 'aria-describedby="missing" aria-invalid="true"')
      .replace('type="button"', 'type="submit" style="color:red"')
      .replace("acc-shell-content", "acc-shell-content custom");
    const result = validatePrototype(broken, context);
    expect(result.valid).toBe(false);
    expect(result.coverage).toContainEqual(expect.stringContaining("browser and human review"));
    expect(result.findings.map((finding) => finding.ruleId)).toEqual(expect.arrayContaining([
      "unresolved-reference", "input-label", "input-error", "button-type", "token-usage", "unsupported-pattern",
    ]));
    expect(result.findings).toContainEqual(expect.objectContaining({
      ruleId: "unsupported-pattern", severity: "warning", check: "static", location: { line: 9, column: 3, offset: expect.any(Number) },
      message: expect.any(String), remediation: expect.any(String),
    }));
    expect(bundlePrototype(broken, context, catalog)).toMatchObject({ ok: false, findings: result.findings });
  });
  it("blocks external links, hidden execution surfaces, bridge hooks, unapproved imports and path traversal", () => {
    const samples = [
      '<a href="https://example.invalid/">External</a>',
      '<a href="../../theme.css">Local file</a>',
      '<a href="jav&#x61;script:alert(1)">Script</a>',
      '<img srcset="https://example.invalid/a.png 1x">',
      '<template shadowrootmode="open"><script>fetch("/test")</script></template>',
      '<script>window.parent.postMessage("hello", "*")</script>',
      '<link rel="stylesheet" href="https://example.invalid/a.css">',
      '<style>@import "https://example.invalid/a.css";</style>',
      '<iframe srcdoc="&lt;script>alert(1)&lt;/script>"></iframe>',
      '<svg><a href="/relative">link</a></svg>',
      '<meta http-equiv="refresh" content="0; url=https://example.invalid/">',
      '<div data-ai-host="bridge" onpointerover="alert(1)">Events</div>',
    ];
    for (const payload of samples) {
      const html = demo.replace("</main>", payload + "</main>");
      expect(bundlePrototype(html, context, catalog).ok, payload).toBe(false);
    }
  });
  it("inlines licensed PNG and font bytes with profile-scoped approval and integrity", () => {
    const assets = JSON.parse(read("../fixtures/approved-assets.json"));
    const profileWithAssets = { ...profile, id: "asset-test", assets: [...profile.assets, "test-square", "test-font"], fontAsset: "test-font" };
    const resolver = new Catalog([profileWithAssets], assets);
    const html = demo.replace("</main>", '<img data-acc-asset="test-square" alt="Purple square"></main>');
    const approved = resolver.resolve({ ...pins, profileId: "asset-test" }, "local");
    const output = bundlePrototype(html, approved, resolver);
    expect(output.ok).toBe(true);
    expect(output.html).toContain("src=\"data:image/png;base64,");
    expect(output.html).toContain("url(\"data:font/woff2;base64,");
    expect(output.assets).toEqual(expect.arrayContaining(assets.map(({ id, mime, sha256, license }) =>
      ({ id, source: mime, sha256, license }))));
    expect(bundlePrototype(html, context, catalog).ok).toBe(false);
    expect(() => new Catalog([profileWithAssets], [{ ...assets[0], sha256: "0".repeat(64) }, assets[1]])).toThrow("integrity");
    expect(() => new Catalog([profileWithAssets], [assets[0]])).toThrow("missing asset");
    expect(() => resolver.resolve({ profileId: "asset-test" }, { profileKeys: new Set() })).toThrow("unavailable");
  });
  it("bundles deterministic content with warnings, strict asset selection and explicit size failures", () => {
    const html = "<!-- prototype -->\n" + demo.replace("<head>", "<head class=\"custom\">");
    const result = bundlePrototype(html, context, catalog);
    expect(result).toEqual(bundlePrototype(html, context, catalog));
    expect(result.ok).toBe(true);
    expect(result.html).toMatch(/<head class="custom"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy"/);
    expect(result.html).toContain("--acc-primary: #563879");
    expect(result.assets.map(({ id }) => id)).toEqual(["theme", "disclosure"]);
    expect(result.findings).toContainEqual(expect.objectContaining({ severity: "warning" }));
    expect(bundlePrototype(demo, catalog.resolve({}, "local"), catalog)).toMatchObject({
      ok: false, findings: expect.arrayContaining([expect.objectContaining({ ruleId: "profile-extension" })]),
    });
    expect(() => bundlePrototype(html, context, catalog, 1024)).toThrowError(expect.objectContaining({ code: "OUTPUT_TOO_LARGE" }));
    expect(() => validatePrototype(html, catalog.resolve({ target: "react" }, "local"))).toThrowError(expect.objectContaining({ code: "UNSUPPORTED_TARGET" }));
  });
});
