# Accelerate Tooling

Scaffolding, agent operations, AST tools and developer presets.

Install with `npm install @accelerate/tooling`. See the [Accelerate SDK catalog](https://www.npmjs.com/package/@accelerate/sdk) for the other packages.

Run `npx --package @accelerate/tooling create-accelerate --help` to use the existing scaffolding CLI. Use `npx --package @accelerate/tooling accelerate-migrate --help` to preview and apply legacy import changes. See the [Angular adoption guide](https://github.com/archubbuck/accelerate/blob/main/docs/angular-adoption.md).

## Import migration

Use the subpaths below. Update related imports together wherever your app shares class or provider identity.

| Existing import | Replacement import |
| --- | --- |
| `@accelerate/create-accelerate` | `@accelerate/tooling/create` |
| `@accelerate/eslint-config` | `@accelerate/tooling/eslint` |
| `@accelerate/tooling-ast` | `@accelerate/tooling/ast` |
| `@accelerate/tooling-core` | `@accelerate/tooling/core` |
| `@accelerate/tooling-patches` | `@accelerate/tooling/patches` |
| `@accelerate/tooling-project` | `@accelerate/tooling/project` |
| `@accelerate/tooling-registry` | `@accelerate/tooling/registry` |
| `@accelerate/typescript-config/base.json` | `@accelerate/tooling/tsconfig/base.json` |
| `@accelerate/typescript-config/library.json` | `@accelerate/tooling/tsconfig/library.json` |
