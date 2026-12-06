# Accelerate Config

Configuration, secrets and feature flags.

Install with `npm install @acceleratorsdk/config`. See the [Accelerate SDK catalog](https://www.npmjs.com/package/@acceleratorsdk/sdk) for the other packages.

## Import migration

Use the subpaths below. Update related imports together wherever your app shares class or provider identity.

| Existing import | Replacement import |
| --- | --- |
| `@accelerate/config-core` | `@acceleratorsdk/config/config` |
| `@accelerate/config-node` | `@acceleratorsdk/config/config/node` |
| `@accelerate/feature-flags-core` | `@acceleratorsdk/config/flags` |
| `@accelerate/feature-flags-memory` | `@acceleratorsdk/config/flags/memory` |
| `@accelerate/feature-flags-postgres` | `@acceleratorsdk/config/flags/postgres` |
| `@accelerate/secrets-core` | `@acceleratorsdk/config/secrets` |
| `@accelerate/config` | `@acceleratorsdk/config` |
| `@accelerate/config/config` | `@acceleratorsdk/config/config` |
| `@accelerate/config/config/node` | `@acceleratorsdk/config/config/node` |
| `@accelerate/config/flags` | `@acceleratorsdk/config/flags` |
| `@accelerate/config/flags/memory` | `@acceleratorsdk/config/flags/memory` |
| `@accelerate/config/flags/postgres` | `@acceleratorsdk/config/flags/postgres` |
| `@accelerate/config/secrets` | `@acceleratorsdk/config/secrets` |
