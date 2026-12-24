# Accelerate Tooling

Scaffolding, agent operations, AST tools and developer presets.

Install with `npm install @acceleratorsdk/tooling`. See the [Accelerate SDK catalog](https://www.npmjs.com/package/@acceleratorsdk/sdk) for the other packages.

Run `npx --package @acceleratorsdk/tooling create-accelerate --help` to use the existing scaffolding CLI. The CLI still accepts existing catalog IDs. Use `accelerate-ui-inventory` to identify tables in an existing app. See the [UI adoption guide](../../docs/ui-adoption.md).

## Import migration

Use the subpaths below. Update related imports together wherever your app shares class or provider identity.

| Existing import | Replacement import |
| --- | --- |
| `@accelerate/create-accelerate` | `@acceleratorsdk/tooling/create` |
| `@accelerate/eslint-config` | `@acceleratorsdk/tooling/eslint` |
| `@accelerate/tooling-ast` | `@acceleratorsdk/tooling/ast` |
| `@accelerate/tooling-core` | `@acceleratorsdk/tooling/core` |
| `@accelerate/tooling-patches` | `@acceleratorsdk/tooling/patches` |
| `@accelerate/tooling-project` | `@acceleratorsdk/tooling/project` |
| `@accelerate/tooling-registry` | `@acceleratorsdk/tooling/registry` |
| `@accelerate/typescript-config/base.json` | `@acceleratorsdk/tooling/tsconfig/base.json` |
| `@accelerate/typescript-config/library.json` | `@acceleratorsdk/tooling/tsconfig/library.json` |
| `@accelerate/tooling` | `@acceleratorsdk/tooling` |
| `@accelerate/tooling/ast` | `@acceleratorsdk/tooling/ast` |
| `@accelerate/tooling/core` | `@acceleratorsdk/tooling/core` |
| `@accelerate/tooling/create` | `@acceleratorsdk/tooling/create` |
| `@accelerate/tooling/eslint` | `@acceleratorsdk/tooling/eslint` |
| `@accelerate/tooling/patches` | `@acceleratorsdk/tooling/patches` |
| `@accelerate/tooling/project` | `@acceleratorsdk/tooling/project` |
| `@accelerate/tooling/registry` | `@acceleratorsdk/tooling/registry` |
| `@accelerate/tooling/tsconfig/base.json` | `@acceleratorsdk/tooling/tsconfig/base.json` |
| `@accelerate/tooling/tsconfig/library.json` | `@acceleratorsdk/tooling/tsconfig/library.json` |
