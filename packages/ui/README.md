# Accelerate UI

Shared component catalog, theme, application state, forms, notifications, tables and administration UI.

Install with `npm install @accelerate/ui`. See the [Accelerate SDK catalog](https://www.npmjs.com/package/@accelerate/sdk) for the other packages.

Import `@accelerate/ui/theme.css` once and apply `acc-theme` to the application root. The light theme is the default. Set `data-theme="dark"` on the root for the dark theme. Components and tokens are scoped to that root. See the [component catalog](../../docs/ui-components.md) for React, Angular, and plain HTML usage. See the [administration console guide](../../docs/admin-console.md) for access management, audit history, and log search.

## Import migration

Use the subpaths below. Update related imports together wherever your app shares class or provider identity.

| Existing import | Replacement import |
| --- | --- |
| `@accelerate/forms-core` | `@accelerate/ui/forms` |
| `@accelerate/notifications-core` | `@accelerate/ui/notifications` |
| `@accelerate/state-core` | `@accelerate/ui/state` |
| `@accelerate/tables-core` | `@accelerate/ui/tables` |
