# Accelerate

**Accelerate** is a TypeScript monorepo of reusable, independently published npm packages for application development. The public SDK uses the `@acceleratorsdk` scope, with framework-specific integrations for Angular, React, and Node.js.

Packages are designed to be consumed independently. The repository also contains standalone demo applications that install **published npm artifacts**.

## Packages

See the [Accelerate SDK catalog](packages/sdk/README.md) for the consolidated package lineup and migration map. The release groups the existing packages into 14 capability families, including the [HTTP suite](packages/http/README.md).

### Application foundations

These workspace modules provide the implementations behind the consolidated families. See the catalog for current npm install names and import paths.

| Package | Purpose | Documentation |
| --- | --- | --- |
| `@accelerate/errors-core` | Typed errors and safe API error responses | [README](packages/errors-core/README.md) |
| `@accelerate/validation-core` | Framework-neutral validation schemas and typed results | [README](packages/validation-core/README.md) |
| `@accelerate/config-core` | Typed configuration parsing, defaults, and fail-fast errors | [README](packages/config-core/README.md) |
| `@accelerate/config-node` | Node.js environment configuration adapter | [README](packages/config-node/README.md) |
| `@accelerate/health-core` | Dependency health check aggregation and timeouts | [README](packages/health-core/README.md) |
| `@accelerate/health-node` | Node.js HTTP health endpoint adapter | [README](packages/health-node/README.md) |
| `@accelerate/testing-core` | Typed assertions and asynchronous testing helpers | [README](packages/testing-core/README.md) |
| `@accelerate/testing-fixtures` | Deterministic fixture factories and seeded test data | [README](packages/testing-fixtures/README.md) |

### Authorization

The [identity, Angular and React packages](packages/sdk/README.md#import-migration) expose these implementations.

Define permissions in code and manage roles, grants, and user assignments dynamically. Enforce authorization on the server; frontend integrations are for presentation.

| Package | Purpose | Documentation |
| --- | --- | --- |
| [`@accelerate/authorization-core`](https://www.npmjs.com/package/@accelerate/authorization-core) | Framework-independent RBAC engine, permission definitions, and storage contracts | [README](packages/authorization-core/README.md) |
| [`@accelerate/authorization-postgres`](https://www.npmjs.com/package/@accelerate/authorization-postgres) | PostgreSQL-backed roles, grants, and assignments | [README](packages/authorization-postgres/README.md) |
| [`@accelerate/authorization-react`](https://www.npmjs.com/package/@accelerate/authorization-react) | React provider, hooks, and permission-aware components | [README](packages/authorization-react/README.md) |
| [`@accelerate/authorization-angular`](https://www.npmjs.com/package/@accelerate/authorization-angular) | Angular dependency injection, signals, and authorization directives | [README](packages/authorization-angular/README.md) |

### Logging

The [observability, Angular and React packages](packages/sdk/README.md#import-migration) expose these implementations.

Emit structured logs through a framework-neutral logger and optional platform adapters. Configure log levels, context, sensitive-field redaction, and transports without a global logger.

| Package | Purpose | Documentation |
| --- | --- | --- |
| [`@accelerate/logging-core`](https://www.npmjs.com/package/@accelerate/logging-core) | Structured logging, child loggers, redaction, and transports | [README](packages/logging-core/README.md) |
| [`@accelerate/logging-node`](https://www.npmjs.com/package/@accelerate/logging-node) | Node.js async request context and stream transport | [README](packages/logging-node/README.md) |
| [`@accelerate/logging-react`](https://www.npmjs.com/package/@accelerate/logging-react) | React logging provider and hook | [README](packages/logging-react/README.md) |
| [`@accelerate/logging-angular`](https://www.npmjs.com/package/@accelerate/logging-angular) | Angular DI integration and optional error handler | [README](packages/logging-angular/README.md) |
| [`@accelerate/logging-otel`](https://www.npmjs.com/package/@accelerate/logging-otel) | OpenTelemetry Logs API transport and active trace context | [README](packages/logging-otel/README.md) |

See the [logging architecture and examples](docs/logging.md) for cross-package usage. Check npm for the availability of a package version before installing it; source code and documentation may precede publication.

## Package registry

The [package registry](registry/README.md) tracks implemented and proposed packages, lifecycle status, priorities, and roadmap waves. Browse the [generated package catalog](docs/package-registry.md).

```sh
pnpm registry:validate
pnpm registry:list
pnpm registry:show -- errors-core
pnpm registry:roadmap
pnpm registry:report
pnpm registry:graph
pnpm registry:docs
pnpm registry:next
pnpm registry:search -- authentication
pnpm registry:readiness
pnpm registry:agent-context -- http
```

Every new workspace package must have a registry entry. The dedicated registry GitHub Actions workflow validates workspace coverage and generated documentation.

## Quick start

Install only the libraries your application needs:

```sh
npm install @acceleratorsdk/observability
```

```ts
import { createLogger } from "@acceleratorsdk/observability/logging";

const logger = createLogger({ service: "my-service", level: "info" });
logger.info("Application started", { component: "bootstrap" });
```

For authorization and logging imports, see the [identity](packages/identity/README.md) and [observability](packages/observability/README.md) migration tables.

## Repository development

**Prerequisites:** Node.js 24, pnpm 9.15.4, and Corepack. Some authorization tests and demos require PostgreSQL; see the relevant demo instructions.

```sh
corepack enable
pnpm install
pnpm build
pnpm typecheck
pnpm test
```

The root scripts run across the pnpm workspace. Applications under `apps/` are independent npm consumers and are intentionally not part of the workspace.

## AI-assisted development

Use the [development workflow guide](docs/ai-development-workflows.md) to start with a scoped brief, run versioned operations, and resume from saved evidence.

## Design-system authoring

Use the [Accelerate Design MCP](docs/design-mcp.md) to retrieve component contracts and tokens, validate standalone HTML, and export offline prototypes from VS Code or Glean.

## Demo applications

| Suite | Applications | Guide |
| --- | --- | --- |
| **AI Trading Lab** | Next.js trading practice and research sandbox | [AI Trading Lab demo](apps/ai-trading-lab/README.md) |
| **Workbranch** | Angular project management with a tree canvas, access administration, audit history, and searchable logs | [Workbranch demo](apps/project-tree/README.md) |
| **UI Builder** | Angular page generation and editing through chat | [UI Builder demo](apps/agentic-ui-builder/README.md) |

Install demo dependencies within each app directory as described in its guide. Workbranch provides a public, read-only administration demo.

## Publishing and verification

The repository provides manually triggered GitHub Actions workflows:

- [Bootstrap npm packages (one-time token)](.github/workflows/bootstrap-npm.yml): initial publication of package names that are not yet on npm.
- [Publish npm packages](.github/workflows/publish.yml): builds, typechecks, tests, and publishes unpublished versions using npm trusted publishing (OIDC).
- [Workbranch demo CI](.github/workflows/project-tree-demo-ci.yml) checks the application and its administration demo. [SDK CI](.github/workflows/ci.yml) checks installed packages for React, Angular, HTTP log correlation, and OpenTelemetry.
- [AI Trading Lab demo CI](.github/workflows/ai-trading-lab-demo-ci.yml) runs the architecture checks, unit and integration tests, and production build.

Each package version is immutable on npm: bump the version before republishing changed code or README content. Configure npm trusted publishing **for each package** before using the normal publish workflow; new package names may require token-based bootstrap first. The publish workflow skips versions that already exist in the registry.

## Security and support

- Enforce authorization at the backend. Client-side permission checks are not a security boundary.
- Configure logging redaction and avoid placing secrets in free-text log messages. Transport delivery is best-effort unless your application provides stronger guarantees.
- OpenTelemetry export requires an SDK/exporter configured by the consuming application.

[Report an issue or request a feature](https://github.com/archubbuck/accelerate/issues) · [Browse source](https://github.com/archubbuck/accelerate)
