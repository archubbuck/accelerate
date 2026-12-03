import assert from "node:assert/strict";
import { test } from "node:test";
import { familyManifest } from "./consolidation-manifests.mjs";

test("the Angular family preserves the supported floor and accepts Angular 21 and 22", () => {
  const catalog = {
    families: { "@accelerate/angular": { sourceExports: { "./components": "components" } } },
    migrations: {
      "@accelerate/authorization-angular": { family: "@accelerate/angular", entry: "./authorization" },
      "@accelerate/logging-angular": { family: "@accelerate/angular", entry: "./logging" },
    },
  };
  const manifest = familyManifest("@accelerate/angular", "Angular bindings.", catalog, () => ({
    version: "0.1.0",
    peerDependencies: { "@angular/core": ">=19 <21", "@angular/common": ">=19 <21" },
  }));
  assert.equal(manifest.peerDependencies["@angular/core"], ">=19 <23");
  assert.equal(manifest.peerDependencies["@angular/common"], ">=19 <23");
  assert.equal(manifest.exports["./authorization"].default, "./dist/modules/authorization-angular/fesm2022/accelerate-authorization-angular.mjs");
  assert.equal(manifest.exports["./logging"].default, "./dist/modules/logging-angular/fesm2022/accelerate-logging-angular.mjs");
  assert.deepEqual(manifest.exports["./components"], {
    types: "./dist/features/components.d.ts",
    default: "./dist/features/components.js",
  });
});
