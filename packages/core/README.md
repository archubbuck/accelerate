# Accelerate Core

Time, decimal arithmetic, validation and shared errors.

Install with `npm install @acceleratorsdk/core`. See the [Accelerate SDK catalog](https://www.npmjs.com/package/@acceleratorsdk/sdk) for the other packages.

See [typed state machines](https://github.com/archubbuck/accelerate/blob/main/docs/state-machine.md) for guarded transitions and optimistic revisions.

## Import migration

Use the subpaths below. Update related imports together wherever your app shares class or provider identity.

| Existing import | Replacement import |
| --- | --- |
| `@accelerate/decimal-core` | `@acceleratorsdk/core/decimal` |
| `@accelerate/errors-core` | `@acceleratorsdk/core/errors` |
| `@accelerate/time-core` | `@acceleratorsdk/core/time` |
| `@accelerate/validation-core` | `@acceleratorsdk/core/validation` |
| `@accelerate/core` | `@acceleratorsdk/core` |
| `@accelerate/core/decimal` | `@acceleratorsdk/core/decimal` |
| `@accelerate/core/errors` | `@acceleratorsdk/core/errors` |
| `@accelerate/core/state-machine` | `@acceleratorsdk/core/state-machine` |
| `@accelerate/core/time` | `@acceleratorsdk/core/time` |
| `@accelerate/core/validation` | `@acceleratorsdk/core/validation` |
