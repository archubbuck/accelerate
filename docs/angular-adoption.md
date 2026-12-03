# Adopt Accelerate in an Angular app

Start with one capability. `@accelerate/angular` contains the Angular adapters. `@accelerate/ui` supplies optional CSS and framework-neutral controllers. `@accelerate/sdk` is the package catalog. Install the family that owns an import your app uses directly.

| Capability | Angular import | Existing application integration |
| --- | --- | --- |
| Logging | `@accelerate/angular/logging` | Add a logger while keeping your application's error handler and telemetry policy. |
| Authorization | `@accelerate/angular/authorization` | Load permissions from your existing backend and enforce them on the server. |
| Authentication | `@accelerate/angular/authentication` | Supply your existing backend session client through `AUTHENTICATION_CLIENT`. |
| Configuration | `@accelerate/angular/config` | Bind public browser configuration through a typed injection token. |
| HTTP | `@accelerate/angular/http` | Adapt an existing Angular HTTP client where a feature needs the Accelerate HTTP contract. |
| Forms, state, tables | `@accelerate/angular/forms`, `@accelerate/angular/state`, `@accelerate/angular/tables` | Connect controllers to Angular signals while keeping existing forms and grid renderers. |

## Compatibility

The release matrix builds packed standalone and migrated NgModule consumers using Angular CLI 21.2.0 and 22.0.0 on Node 24. Use the [Angular version table](https://angular.dev/reference/versions) to select matching Angular, Node, TypeScript, and RxJS versions. The SDK peer range also accepts Angular 19 and 20. Treat those versions as compatibility targets that need verification in the consuming app. Angular's maintenance schedule is published [in the upstream release policy](https://angular.dev/reference/releases).

## Start a new app

Bootstrap with your approved Angular CLI version. The example uses 22.0.0 to match one matrix entry. Select the approved Accelerate version from your package registry and commit the lockfile.

```sh
npx @angular/cli@22.0.0 new operations-console --standalone --routing --package-manager npm
cd operations-console
npm install --save-exact @accelerate/angular
```

In `src/app/app.config.ts`, add `provideLogging({ service: "operations-console", level: "info" })` to the existing application providers.

```ts
import { provideLogging } from "@accelerate/angular/logging";
```

In a component or service field initializer, call `injectLogger("ScheduleSummary")` and log a synthetic event from an existing action. Keep the starter's router and error providers. Run `npm run build -- --configuration production` and verify the event in local development.

## Adopt one capability in an existing app

1. Create a branch with a passing production build and clean lockfile. Choose a low-risk slice such as adding logging to a read-only schedule view. Include shared Angular libraries that supply providers or consume the same injection tokens.
2. Add the approved Angular package to the app's dependency-owning manifest. For standalone apps, register the provider in `ApplicationConfig.providers`. For NgModule apps, put it in the root module's `providers`. In an Nx workspace, use the actual project source paths and run the existing project build and test targets. Leave route, provider, and interceptor ordering under application control.
3. Verify the changed route with the current design system and authentication. Keep Angular Material, Kendo UI, or internal controls as the rendering layer. For Accelerate presentation directives, import `@accelerate/ui/theme.css` once and scope the `acc-theme` class to the pilot feature. Test keyboard navigation, focus, and contrast with the app's theme.
4. Keep the existing identity provider and backend session contract. Map permissions from the server, refresh them when identities change, and reset the Angular authorization snapshot on logout. Log stable event names and approved fields. Review redaction and transports before routing events to centralized telemetry.
5. Keep the pilot in a reversible commit or release. To roll back, revert its source, manifest, and lockfile changes as a unit, reinstall from the restored lockfile, then rebuild and redeploy the prior artifact.

## Migrate a single page or component

For the smallest pilot, select the page or component's TypeScript file. If the feature owns several files, list the files explicitly or pass its dedicated feature directory.

```sh
npx --package @accelerate/tooling@0.1.1 accelerate-migrate apps/scheduler/src/app/schedule/schedule-summary.component.ts
```

Run this command from the workspace root once the tooling version is available in your registry. Review the preview, add any listed canonical packages at approved versions, and rerun the same command with `--apply`. A file target edits only that file. The command leaves sibling components, templates, styles, dependency manifests, and imported files outside the selection.

For an existing app adopting Accelerate for the first time, wire the chosen SDK capability into that feature manually. For example, a route can register `provideLogging(...)` in its route `providers` and the page can call `injectLogger(...)` from the canonical package. A reusable component can consume a provider from its owning route or application injector.

Check the provider boundary before moving an existing import. When a component consumes an injection token registered elsewhere, the provider and its consumers must use the same legacy or canonical token. Use a feature-local provider when the capability can be isolated. If the component needs a shared identity or authorization instance, migrate that provider and its affected consumers together. Keep legacy dependencies installed for pages that still use them. Verify the pilot and at least one adjacent legacy route before rollout.

## Replace controls and behavior within the selected feature

Start with a list of the page's controls, actions, API calls, and states. Record what users need to keep, such as submit behavior, keyboard navigation, sorting, pagination, loading, retry, and empty states. Migrate a control only after identifying the Angular equivalent and how it maps to those behaviors.

| Existing responsibility | Accelerate replacement | Feature-owned contract |
| --- | --- | --- |
| Action or submit button | `AccButton` on a native `button` | Keep the explicit button type, click handler, disabled state, and accessible name. |
| Titled panel | `AccSectionCard` on a native `section` | Keep its heading, content, and accessible label. |
| Loading, empty, or error notice | `AccInlineNotice` with `accTone` | Set the tone and provide the existing message and retry action. |
| Page requests, loading, and retry | `createTable` from `@accelerate/ui/tables` and `toTableSignal` from `@accelerate/angular/tables` | Adapt the existing client to `TableDataProvider`, including cancellation, row mapping, and pagination conventions. |
| Vendor grid features such as pinned columns or specialized editors | A feature-owned grid component backed by the current renderer | Expose feature row data and actions through its inputs and outputs. Keep vendor types and callbacks inside the component. |

Import the three presentation directives from `@accelerate/angular/components`. Load `@accelerate/ui/theme.css` once and scope `acc-theme` to the feature. For example, replace a legacy action's custom disabled input and output with the equivalent native button bindings. Keep the retry handler.

```html
<legacy-action [isDisabled]="loading()" (pressed)="reload()">Retry</legacy-action>
```

```html
<button accButton type="button" accVariant="secondary"
  [disabled]="loading()" (click)="reload()">
  Retry
</button>
```

The [scheduling page](../tools/registry/fixtures/angular-schedule/schedule-page.ts) replaces presentation controls and delegates data loading and pagination to Accelerate. Its [data adapter](../tools/registry/fixtures/angular-schedule/schedule-data.ts) maps the existing client's one-based page numbers and response fields to the Accelerate table contract and forwards cancellation. The component receives the existing client through an injection token, so it can use the same backend while adjacent pages continue using their existing integration.

Verify the selected feature's success, loading, empty, and failure paths with its existing tests. Check the user actions and navigation of one adjacent legacy route before rolling out the feature.

## Move legacy Accelerate imports to canonical packages

The migration command ships in `@accelerate/tooling@0.1.1`. Use that version once it is available in your approved registry. From the dependency-owning workspace root, preview the paths you want to migrate.

```sh
npx --package @accelerate/tooling@0.1.1 accelerate-migrate apps/scheduler/src libs/shared-auth/src
```

For a single Angular CLI app, pass `src` instead. The JSON report shows source locations, suggested package names, and references for manual review. The command uses the canonical SDK catalog and recognizes exact legacy module strings in imports, re-exports, type imports, and literal dynamic imports. It reports legacy CommonJS references, known legacy packages with unmapped subpaths, and computed imports that visibly contain the Accelerate scope. Review module aliases, generated files, custom build configuration, and dependencies in any excluded paths separately.

Install approved versions of the direct packages listed in the preview. Then rerun the same command with `--apply`.

```sh
npx --package @accelerate/tooling@0.1.1 accelerate-migrate apps/scheduler/src libs/shared-auth/src --apply
```

The command edits TypeScript and JavaScript module specifiers in the selected source paths. Review the diff, address manual findings, and rerun the preview. Leave legacy dependencies installed until their last consumers have moved. Providers, injection tokens, and consumers within one Angular injector must move together, because identical token names from separate packages can refer to distinct objects.

Run the app's type checks, tests, and production build, and verify authentication, API calls, and telemetry on the pilot route. Remove unused legacy packages with the workspace's package manager and confirm a clean install from the committed lockfile. For npm, use `npm ci` and inspect the resolved Angular and Accelerate versions with `npm ls`.

## Evidence for production approval

Capture the exact package versions and lockfile, packed-consumer results, and the app's test and rollback evidence. Confirm registry mirroring and provenance with the release owner. Generate an SBOM from the consumer's approved dependency tree and review package and dependency licenses with the owning team. The Accelerate repository currently has no explicit license file. Resolve the license grant, private security reporting route, and support owner before production adoption. Validate your organization's browser, CSP, accessibility, and telemetry requirements in the pilot environment.
