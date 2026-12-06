# Accelerate React

React bindings and standalone styled components from the shared UI catalog.

Install with `npm install @acceleratorsdk/react`. See the [Accelerate SDK catalog](https://www.npmjs.com/package/@acceleratorsdk/sdk) for the other packages.

Use React 18 or newer and matching React declarations for TypeScript projects. See the [component catalog](../../docs/ui-components.md) and [sample app UI guide](https://github.com/archubbuck/accelerate/blob/main/docs/sample-app-ui.md) for the styled components and theme.

## Import migration

Use the subpaths below. Update related imports together wherever your app shares class or provider identity.

| Existing import | Replacement import |
| --- | --- |
| `@accelerate/authentication-react` | `@acceleratorsdk/react/authentication` |
| `@accelerate/authorization-react` | `@acceleratorsdk/react/authorization` |
| `@accelerate/config-react` | `@acceleratorsdk/react/config` |
| `@accelerate/forms-react` | `@acceleratorsdk/react/forms` |
| `@accelerate/http-react` | `@acceleratorsdk/react/http` |
| `@accelerate/logging-react` | `@acceleratorsdk/react/logging` |
| `@accelerate/state-react` | `@acceleratorsdk/react/state` |
| `@accelerate/tables-react` | `@acceleratorsdk/react/tables` |
| `@accelerate/react` | `@acceleratorsdk/react` |
| `@accelerate/react/authentication` | `@acceleratorsdk/react/authentication` |
| `@accelerate/react/authorization` | `@acceleratorsdk/react/authorization` |
| `@accelerate/react/components` | `@acceleratorsdk/react/components` |
| `@accelerate/react/config` | `@acceleratorsdk/react/config` |
| `@accelerate/react/forms` | `@acceleratorsdk/react/forms` |
| `@accelerate/react/http` | `@acceleratorsdk/react/http` |
| `@accelerate/react/logging` | `@acceleratorsdk/react/logging` |
| `@accelerate/react/state` | `@acceleratorsdk/react/state` |
| `@accelerate/react/tables` | `@acceleratorsdk/react/tables` |
