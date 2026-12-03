# Accelerate Angular

Angular bindings and styled UI primitives for Accelerate.

Install with `npm install @accelerate/angular`. See the [Accelerate SDK catalog](https://www.npmjs.com/package/@accelerate/sdk) for the other packages.

The declared peer range accepts Angular 19 through 22 with matching core and common versions, plus RxJS 7.4 or newer within version 7. Release checks build isolated CLI consumers with Angular 21.2.0 and 22.0.0 on Node 24. Import the button, section card, and inline notice directives from `@accelerate/angular/components`, and load `@accelerate/ui/theme.css` once. See the [Angular adoption guide](https://github.com/archubbuck/accelerate/blob/main/docs/angular-adoption.md) for feature replacement, adapters, and rollback.

## Import migration

Use the subpaths below. Update related imports together wherever your app shares class or provider identity.

| Existing import | Replacement import |
| --- | --- |
| `@accelerate/authentication-angular` | `@accelerate/angular/authentication` |
| `@accelerate/authorization-angular` | `@accelerate/angular/authorization` |
| `@accelerate/config-angular` | `@accelerate/angular/config` |
| `@accelerate/forms-angular` | `@accelerate/angular/forms` |
| `@accelerate/http-angular` | `@accelerate/angular/http` |
| `@accelerate/logging-angular` | `@accelerate/angular/logging` |
| `@accelerate/state-angular` | `@accelerate/angular/state` |
| `@accelerate/tables-angular` | `@accelerate/angular/tables` |
