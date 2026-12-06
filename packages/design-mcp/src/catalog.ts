import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import * as z from "zod/v4";
import { fontFamily, loadAssets, type AdopterAsset } from "./assets.js";
import { disclosureAsset, disclosureExample, disclosureScript, patterns, themeAsset } from "./patterns.js";

export const digest = (data: string) => createHash("sha256").update(data).digest("hex");
export const version = z.string().max(64).regex(/^\d+\.\d+\.\d+$/);
export const identifier = z.string().max(64).regex(/^[a-z][a-z0-9-]*$/);
export const theme = z.enum(["light", "dark"]);
export const target = z.enum(["html", "react"]);
export const selection = {
  sdkVersion: version.optional(),
  profileId: identifier.optional(),
  profileVersion: version.optional(),
  target: target.optional(),
  theme: theme.optional(),
};
export type Selection = z.infer<z.ZodObject<typeof selection>>;

const tokenOverrides = z.partialRecord(
  z.enum(["--acc-primary", "--acc-primary-hover", "--acc-on-primary", "--acc-focus", "--acc-selected"]),
  z.string().regex(/^#[0-9a-fA-F]{6}$/),
);

export const profileSchema = z.strictObject({
  schemaVersion: z.literal(1),
  id: identifier,
  version,
  sdkVersions: z.array(version).min(1).max(16),
  themes: z.strictObject({ light: tokenOverrides, dark: tokenOverrides.optional() }),
  assets: z.array(identifier).min(1).max(10),
  fontAsset: identifier.optional(),
  extensions: z.array(z.literal("button-disclosure")).max(1),
  examples: z.array(z.literal("button-disclosure")).max(1),
  rules: z.array(z.literal("require-main-heading")).max(1),
});
const catalogSchema = z.strictObject({
  schemaVersion: z.literal(1),
  sdkVersion: version,
  uiVersion: version,
  reactVersion: version,
  angularVersion: version,
  api: z.record(z.string(), z.string()),
});

export type Profile = z.infer<typeof profileSchema>;
type ProfileEntry = { profile: Profile; private: boolean };
export type Access = { profileKeys: ReadonlySet<string> } | "local";
const describeProfile = (profile: Profile) => ({
  id: profile.id, version: profile.version, sdkVersions: profile.sdkVersions,
  themes: theme.options.filter((name) => profile.themes[name] !== undefined),
});
const keyOf = (profile: Profile) => profile.id + "@" + profile.version;

export class DesignError extends Error {
  constructor(readonly code: string, message: string) { super(message); }
}

function read(name: string) {
  return readFileSync(new URL(name, import.meta.url), "utf8");
}

function readTokens(css: string, selector: string): Record<string, string> {
  const start = css.indexOf(selector + " {");
  if (start < 0) throw new Error("Missing SDK token selector " + selector);
  const declarations = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries(Array.from(declarations.matchAll(/(--acc-[a-z0-9-]+):\s*([^;]+);/g), ([, key, value]) => [key, value.trim()]));
}

function luminance(color: string) {
  if (!/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(color)) throw new Error("Expected a hex color in SDK theme");
  const raw = color.length === 4 ? color.slice(1).replace(/./g, "$&$&") : color.slice(1);
  const channels = raw.match(/../g)!.map((pair) => {
    const value = Number.parseInt(pair, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function checkContrast(tokens: Record<string, string>) {
  const pairs: [string, string, number][] = [
    ["primary", "on-primary", 4.5], ["primary-hover", "on-primary", 4.5],
    ["primary", "surface", 4.5], ["primary", "selected", 4.5],
    ["text", "selected", 4.5], ["focus", "surface", 3], ["focus", "canvas", 3],
  ];
  for (const [first, second, threshold] of pairs) {
    const a = luminance(tokens["--acc-" + first]);
    const b = luminance(tokens["--acc-" + second]);
    if ((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) < threshold) {
      throw new DesignError("INVALID_PROFILE", "Token contrast below minimum for " + first + " and " + second);
    }
  }
}

export const approvedAssets = {
  [themeAsset]: { kind: "css", source: "@acceleratorsdk/ui/theme.css" },
  [disclosureAsset]: { kind: "script", source: "Accelerate standalone disclosure", sha256: digest(disclosureScript) },
} as const;

export class Catalog {
  readonly metadata = catalogSchema.parse(JSON.parse(read("catalog.json")));
  readonly stylesheet = read("theme.css");
  readonly themeDigest = digest(this.stylesheet);
  readonly #baseTokens = readTokens(this.stylesheet, ".acc-theme");
  readonly #darkTokens = readTokens(this.stylesheet, '.acc-theme[data-theme="dark"]');
  readonly #entries = new Map<string, ProfileEntry>();

  readonly #assets: ReadonlyMap<string, AdopterAsset>;

  constructor(adopterProfiles: readonly unknown[] = [], adopterAssets: readonly unknown[] = []) {
    this.#assets = loadAssets(adopterAssets);
    if (adopterProfiles.length > 32) throw new Error("At most 32 adopter profiles can be configured");
    for (const [definitions, isPrivate] of [
      [["baseline", "meadow"].map((name) => JSON.parse(read("profiles/" + name + ".json")) as unknown), false],
      [adopterProfiles, true],
    ] as const) {
      for (const definition of definitions) {
        const profile = profileSchema.parse(definition);
        if (isPrivate && ["baseline", "meadow"].includes(profile.id)) throw new Error("Reserved profile ID");
        if (this.#entries.has(keyOf(profile))) throw new Error("Duplicate profile " + keyOf(profile));
        if (!profile.assets.includes(themeAsset) || new Set(profile.assets).size !== profile.assets.length ||
            profile.assets.some((id) => !Object.hasOwn(approvedAssets, id) && !this.#assets.has(id)) ||
            (profile.fontAsset && (!profile.assets.includes(profile.fontAsset) || this.#assets.get(profile.fontAsset)?.mime !== "font/woff2")) ||
            (profile.extensions.length > 0 && !profile.assets.includes(disclosureAsset)) ||
            (profile.examples.length > 0 && !profile.extensions.includes("button-disclosure"))) {
          throw new DesignError("INVALID_PROFILE", "Profile references a missing asset or extension");
        }
        for (const name of theme.options) {
          if (profile.themes[name] && Object.keys(profile.themes[name]).length) {
            checkContrast({ ...this.#baseTokens, ...(name === "dark" ? this.#darkTokens : {}), ...profile.themes[name] });
          }
        }
        this.#entries.set(keyOf(profile), { profile, private: isPrivate });
      }
    }
  }

  #accessible(entry: ProfileEntry, access: Access) {
    return !entry.private || access === "local" || access.profileKeys.has(keyOf(entry.profile));
  }

  list(access: Access, sdkVersion = this.metadata.sdkVersion) {
    this.assertSdk(sdkVersion);
    return Array.from(this.#entries.values())
      .filter((entry) => this.#accessible(entry, access))
      .map(({ profile }) => ({ ...describeProfile(profile), compatible: profile.sdkVersions.includes(sdkVersion) }));
  }

  assertSdk(sdkVersion: string) {
    if (sdkVersion !== this.metadata.sdkVersion) throw new DesignError("UNSUPPORTED_SDK", "Discover SDK versions with get_manifest.");
  }

  resolve(input: Selection, access: Access) {
    const { sdkVersion = this.metadata.sdkVersion, profileId = "baseline", target: selectedTarget = "html", theme: selectedTheme = "light" } = input;
    this.assertSdk(sdkVersion);
    const visible = Array.from(this.#entries.values()).filter((entry) =>
      this.#accessible(entry, access) && entry.profile.id === profileId &&
      (input.profileVersion === undefined || entry.profile.version === input.profileVersion));
    if (!visible.length) throw new DesignError("PROFILE_UNAVAILABLE", "The requested profile/version is unavailable. Use list_profiles.");
    if (visible.length > 1) throw new DesignError("PROFILE_VERSION_REQUIRED", "Multiple profile versions are available. Pin profileVersion.");
    const profile = visible[0].profile;
    if (!profile.sdkVersions.includes(sdkVersion)) throw new DesignError("INCOMPATIBLE_PROFILE", "The profile does not support this SDK version.");
    const overrides = profile.themes[selectedTheme];
    if (!overrides) throw new DesignError("UNSUPPORTED_THEME", "The selected profile does not support this theme.");
    const assets = new Map(profile.assets.flatMap((id) => {
      const asset = this.#assets.get(id);
      return asset && selectedTarget === "html" ? [[id, asset] as const] : [];
    }));
    const font = profile.fontAsset ? assets.get(profile.fontAsset) : undefined;
    const effectiveOverrides = { ...overrides, ...(font ? { "--acc-font": fontFamily + ", system-ui, sans-serif" } : {}) };
    const provenance = {
      sdkVersion, profileId, profileVersion: profile.version, target: selectedTarget, theme: selectedTheme,
      profileSha256: digest(JSON.stringify([profile, Array.from(assets.values(), ({ id, sha256 }) => [id, sha256])])), themeSha256: this.themeDigest,
    };
    return {
      provenance, profile, overrides: effectiveOverrides, assets, font,
      tokens: { ...this.#baseTokens, ...(selectedTheme === "dark" ? this.#darkTokens : {}), ...overrides },
    };
  }

  component(id: string) {
    const pattern = patterns.find((candidate) => candidate.id === id);
    if (!pattern) throw new DesignError("UNSUPPORTED_COMPONENT", "Use list_components to discover supported IDs.");
    const { exportName, states, guidance, marker, tag } = pattern;
    const api = this.metadata.api[exportName];
    const mapping = { package: "@acceleratorsdk/react/components", exportName, version: this.metadata.reactVersion };
    return { id, states: [...states], guidance, htmlPattern: { marker, tag }, production: mapping, api,
      sha256: digest(JSON.stringify({ pattern, api, mapping, theme: this.themeDigest })) };
  }

  examples(id: string, context: Resolved) {
    const component = this.component(id);
    const pattern = patterns.find((candidate) => candidate.id === id)!;
    const html = context.provenance.target === "html";
    const example = (exampleId: string, code: string, assets: string[]) =>
      ({ id: exampleId, componentId: id, code, assets, sha256: digest(JSON.stringify([code, assets, component.sha256])) });
    const results = [example(id + "-default", html ? pattern.html : pattern.react, [themeAsset])];
    if (html && id === "button" && context.profile.examples.includes("button-disclosure")) {
      results.push(example("button-disclosure", disclosureExample, [themeAsset, disclosureAsset]));
    }
    return results;
  }
}

export type Resolved = ReturnType<Catalog["resolve"]>;

export const conventions = [
  "Use a full HTML document with doctype, html lang, title and a responsive viewport meta tag.",
  "Apply acc-theme to body and set its data-theme to the resolved theme (light is the default).",
  "Use only reviewed acc-* patterns. Report gaps and preserve the native React production mappings.",
  "Use fragment links only. Use native disclosure with details/summary, or the reviewed disclosure extension when the profile allows it.",
  "Only catalog assets can be embedded. Use img with data-acc-asset and alt for an approved PNG. Selected profile fonts are automatic.",
  "Scripts, styles, event handlers and external references in submitted markup are rejected.",
  "Treat static checks as bounded findings. Review the exported file offline at narrow and wide sizes, including keyboard interaction.",
];
