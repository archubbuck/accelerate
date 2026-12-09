# Accelerate UI

Shared component catalog, theme, application state, forms, notifications, tables, page annotations, and administration UI.

Install with `npm install @acceleratorsdk/ui`. See the [Accelerate SDK catalog](https://www.npmjs.com/package/@acceleratorsdk/sdk) for the other packages.

Import `@acceleratorsdk/ui/theme.css` once and apply `acc-theme` to the application root. The light theme is the default. Set `data-theme="dark"` on the root for the dark theme. Components and tokens are scoped to that root. See the [component catalog](../../docs/ui-components.md) for React, Angular, and plain HTML usage, including the [floating annotation toolbar](../../docs/ui-components.md#annotation-toolbar). See the [administration console guide](../../docs/admin-console.md) for access management, audit history, and log search.

The annotation toolbar switches to a compact, movable control bar while the user picks an element, region, or group.

## Import migration

Use the subpaths below. Update related imports together wherever your app shares class or provider identity.

| Existing import | Replacement import |
| --- | --- |
| `@accelerate/forms-core` | `@acceleratorsdk/ui/forms` |
| `@accelerate/notifications-core` | `@acceleratorsdk/ui/notifications` |
| `@accelerate/state-core` | `@acceleratorsdk/ui/state` |
| `@accelerate/tables-core` | `@acceleratorsdk/ui/tables` |
| `@accelerate/ui` | `@acceleratorsdk/ui` |
| `@accelerate/ui/admin-console` | `@acceleratorsdk/ui/admin-console` |
| `@accelerate/ui/admin-console.css` | `@acceleratorsdk/ui/admin-console.css` |
| `@accelerate/ui/annotation-toolbar` | `@acceleratorsdk/ui/annotation-toolbar` |
| `@accelerate/ui/annotation-toolbar.css` | `@acceleratorsdk/ui/annotation-toolbar.css` |
| `@accelerate/ui/components` | `@acceleratorsdk/ui/components` |
| `@accelerate/ui/data-table` | `@acceleratorsdk/ui/data-table` |
| `@accelerate/ui/data-table.css` | `@acceleratorsdk/ui/data-table.css` |
| `@accelerate/ui/forms` | `@acceleratorsdk/ui/forms` |
| `@accelerate/ui/notifications` | `@acceleratorsdk/ui/notifications` |
| `@accelerate/ui/state` | `@acceleratorsdk/ui/state` |
| `@accelerate/ui/tables` | `@acceleratorsdk/ui/tables` |
| `@accelerate/ui/theme.css` | `@acceleratorsdk/ui/theme.css` |
