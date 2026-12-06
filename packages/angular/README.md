# Accelerate Angular

Angular bindings and standalone styled components from the shared UI catalog.

Install with `npm install @acceleratorsdk/angular`. See the [Accelerate SDK catalog](https://www.npmjs.com/package/@acceleratorsdk/sdk) for the other packages.

Use Angular 19 through 22 with matching core and common versions, plus RxJS 7.4 or newer within version 7. Import standalone styled components from `@acceleratorsdk/angular/components`. See the [component catalog](../../docs/ui-components.md) for templates and interaction contracts. Authorization and logging retain their compiled Angular entry points. Release checks build isolated CLI consumers with Angular 21.2.0 and 22.0.0 on Node 24, using their supported TypeScript versions.

## Import migration

Use the subpaths below. Update related imports together wherever your app shares class or provider identity.

| Existing import | Replacement import |
| --- | --- |
| `@accelerate/authentication-angular` | `@acceleratorsdk/angular/authentication` |
| `@accelerate/authorization-angular` | `@acceleratorsdk/angular/authorization` |
| `@accelerate/config-angular` | `@acceleratorsdk/angular/config` |
| `@accelerate/forms-angular` | `@acceleratorsdk/angular/forms` |
| `@accelerate/http-angular` | `@acceleratorsdk/angular/http` |
| `@accelerate/logging-angular` | `@acceleratorsdk/angular/logging` |
| `@accelerate/state-angular` | `@acceleratorsdk/angular/state` |
| `@accelerate/tables-angular` | `@acceleratorsdk/angular/tables` |
| `@accelerate/angular` | `@acceleratorsdk/angular` |
| `@accelerate/angular/authentication` | `@acceleratorsdk/angular/authentication` |
| `@accelerate/angular/authorization` | `@acceleratorsdk/angular/authorization` |
| `@accelerate/angular/components` | `@acceleratorsdk/angular/components` |
| `@accelerate/angular/config` | `@acceleratorsdk/angular/config` |
| `@accelerate/angular/forms` | `@acceleratorsdk/angular/forms` |
| `@accelerate/angular/http` | `@acceleratorsdk/angular/http` |
| `@accelerate/angular/logging` | `@acceleratorsdk/angular/logging` |
| `@accelerate/angular/state` | `@acceleratorsdk/angular/state` |
| `@accelerate/angular/tables` | `@acceleratorsdk/angular/tables` |
