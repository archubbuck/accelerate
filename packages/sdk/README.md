# Accelerate SDK

Find Accelerate packages, install examples and migration guides.

Choose the package you need. For the HTTP family, run `npm install @acceleratorsdk/http`.

| Package | Version | Capability |
| --- | --- | --- |
| [@acceleratorsdk/sdk](https://www.npmjs.com/package/@acceleratorsdk/sdk) | 0.2.2 | Find Accelerate packages, install examples and migration guides. |
| [@acceleratorsdk/core](https://www.npmjs.com/package/@acceleratorsdk/core) | 0.2.0 | Time, decimal arithmetic, validation and shared errors. |
| [@acceleratorsdk/identity](https://www.npmjs.com/package/@acceleratorsdk/identity) | 0.5.8 | Authentication, authorization, API keys and auditing. |
| [@acceleratorsdk/http](https://www.npmjs.com/package/@acceleratorsdk/http) | 0.3.8 | HTTP clients, Node adapters, resilience, rate limiting and OpenAPI. |
| [@acceleratorsdk/data](https://www.npmjs.com/package/@acceleratorsdk/data) | 0.8.0 | Database adapters, transactions, caches, migrations and coordination. |
| [@acceleratorsdk/messaging](https://www.npmjs.com/package/@acceleratorsdk/messaging) | 0.3.0 | Events, jobs, workflows, scheduling and transactional outbox. |
| [@acceleratorsdk/observability](https://www.npmjs.com/package/@acceleratorsdk/observability) | 0.1.0 | Logging, metrics, tracing, diagnostics and health checks. |
| [@acceleratorsdk/config](https://www.npmjs.com/package/@acceleratorsdk/config) | 0.1.0 | Configuration, secrets and feature flags. |
| [@acceleratorsdk/ui](https://www.npmjs.com/package/@acceleratorsdk/ui) | 0.4.1 | Shared component catalog, theme, application state, forms, notifications, tables, page annotations, and administration UI. |
| [@acceleratorsdk/react](https://www.npmjs.com/package/@acceleratorsdk/react) | 0.4.1 | React bindings and standalone styled components from the shared UI catalog. |
| [@acceleratorsdk/angular](https://www.npmjs.com/package/@acceleratorsdk/angular) | 0.2.1 | Angular bindings and standalone styled components from the shared UI catalog. |
| [@acceleratorsdk/ai](https://www.npmjs.com/package/@acceleratorsdk/ai) | 0.4.9 | Model gateways, prompts, structured output, agents and evaluation. |
| [@acceleratorsdk/testing](https://www.npmjs.com/package/@acceleratorsdk/testing) | 0.1.10 | Fixtures, transport helpers, contract and architecture tests. |
| [@acceleratorsdk/tooling](https://www.npmjs.com/package/@acceleratorsdk/tooling) | 0.2.0 | Scaffolding, AI development workflows, agent operations and developer presets. |

## Additional canonical entry points

- `@acceleratorsdk/sdk` — `@acceleratorsdk/sdk/catalog.json`
- `@acceleratorsdk/core` — `@acceleratorsdk/core/state-machine`
- `@acceleratorsdk/identity` — `@acceleratorsdk/identity/api-keys/postgres`, `@acceleratorsdk/identity/api-keys/service`, `@acceleratorsdk/identity/audit/integrity`, `@acceleratorsdk/identity/audit/postgres/integrity`, `@acceleratorsdk/identity/authentication/oauth`, `@acceleratorsdk/identity/authentication/oidc`, `@acceleratorsdk/identity/authentication/postgres/external`, `@acceleratorsdk/identity/authorization/postgres/scoped`, `@acceleratorsdk/identity/authorization/scoped`
- `@acceleratorsdk/http` — `@acceleratorsdk/http/streaming`, `@acceleratorsdk/http/streaming/memory`, `@acceleratorsdk/http/streaming/websocket`
- `@acceleratorsdk/data` — `@acceleratorsdk/data/document-ingestion`, `@acceleratorsdk/data/document-ingestion/postgres`, `@acceleratorsdk/data/experiments`, `@acceleratorsdk/data/experiments/postgres`, `@acceleratorsdk/data/ledger`, `@acceleratorsdk/data/ledger/memory`, `@acceleratorsdk/data/ledger/postgres`, `@acceleratorsdk/data/provenance`, `@acceleratorsdk/data/provenance/postgres`, `@acceleratorsdk/data/search`, `@acceleratorsdk/data/search/memory`, `@acceleratorsdk/data/search/postgres`, `@acceleratorsdk/data/storage`, `@acceleratorsdk/data/storage/memory`, `@acceleratorsdk/data/storage/s3`, `@acceleratorsdk/data/time-series`, `@acceleratorsdk/data/time-series/postgres`
- `@acceleratorsdk/messaging` — `@acceleratorsdk/messaging/notifications`, `@acceleratorsdk/messaging/notifications/email`, `@acceleratorsdk/messaging/notifications/postgres`, `@acceleratorsdk/messaging/notifications/webhook`
- `@acceleratorsdk/ui` — `@acceleratorsdk/ui/admin-console`, `@acceleratorsdk/ui/admin-console.css`, `@acceleratorsdk/ui/annotation-toolbar`, `@acceleratorsdk/ui/annotation-toolbar.css`, `@acceleratorsdk/ui/components`, `@acceleratorsdk/ui/data-table`, `@acceleratorsdk/ui/data-table.css`, `@acceleratorsdk/ui/theme.css`
- `@acceleratorsdk/react` — `@acceleratorsdk/react/components`
- `@acceleratorsdk/angular` — `@acceleratorsdk/angular/components`
- `@acceleratorsdk/ai` — `@acceleratorsdk/ai/agents/durable`, `@acceleratorsdk/ai/usage/budgets`, `@acceleratorsdk/ai/usage/postgres`

Import `catalog` from `@acceleratorsdk/sdk` for versioned package and entry-point metadata. Optional provider entry points may require their corresponding peer dependencies.

## Import migration

Use the subpaths below. Update related imports together wherever your app shares class or provider identity.

| Existing import | Replacement import |
| --- | --- |
| `@accelerate/agents-core` | `@acceleratorsdk/ai/agents` |
| `@accelerate/ai-core` | `@acceleratorsdk/ai/core` |
| `@accelerate/ai-evaluation` | `@acceleratorsdk/ai/evaluation` |
| `@accelerate/ai-gateway` | `@acceleratorsdk/ai/gateway` |
| `@accelerate/ai-prompts` | `@acceleratorsdk/ai/prompts` |
| `@accelerate/ai-structured` | `@acceleratorsdk/ai/structured` |
| `@accelerate/ai-tools` | `@acceleratorsdk/ai/tools` |
| `@accelerate/ai-usage` | `@acceleratorsdk/ai/usage` |
| `@accelerate/api-keys` | `@acceleratorsdk/identity/api-keys` |
| `@accelerate/audit-core` | `@acceleratorsdk/identity/audit` |
| `@accelerate/audit-postgres` | `@acceleratorsdk/identity/audit/postgres` |
| `@accelerate/authentication-angular` | `@acceleratorsdk/angular/authentication` |
| `@accelerate/authentication-core` | `@acceleratorsdk/identity/authentication` |
| `@accelerate/authentication-node` | `@acceleratorsdk/identity/authentication/node` |
| `@accelerate/authentication-postgres` | `@acceleratorsdk/identity/authentication/postgres` |
| `@accelerate/authentication-react` | `@acceleratorsdk/react/authentication` |
| `@accelerate/authorization-angular` | `@acceleratorsdk/angular/authorization` |
| `@accelerate/authorization-core` | `@acceleratorsdk/identity/authorization` |
| `@accelerate/authorization-postgres` | `@acceleratorsdk/identity/authorization/postgres` |
| `@accelerate/authorization-postgres/admin` | `@acceleratorsdk/identity/authorization/postgres/admin` |
| `@accelerate/authorization-react` | `@acceleratorsdk/react/authorization` |
| `@accelerate/cache-core` | `@acceleratorsdk/data/cache` |
| `@accelerate/cache-memory` | `@acceleratorsdk/data/cache/memory` |
| `@accelerate/cache-redis` | `@acceleratorsdk/data/cache/redis` |
| `@accelerate/config-angular` | `@acceleratorsdk/angular/config` |
| `@accelerate/config-core` | `@acceleratorsdk/config/config` |
| `@accelerate/config-node` | `@acceleratorsdk/config/config/node` |
| `@accelerate/config-react` | `@acceleratorsdk/react/config` |
| `@accelerate/contracts-openapi` | `@acceleratorsdk/http/openapi` |
| `@accelerate/create-accelerate` | `@acceleratorsdk/tooling/create` |
| `@accelerate/data-core` | `@acceleratorsdk/data/core` |
| `@accelerate/data-postgres` | `@acceleratorsdk/data/postgres` |
| `@accelerate/data-prisma` | `@acceleratorsdk/data/prisma` |
| `@accelerate/data-sqlserver` | `@acceleratorsdk/data/sqlserver` |
| `@accelerate/decimal-core` | `@acceleratorsdk/core/decimal` |
| `@accelerate/diagnostics-core` | `@acceleratorsdk/observability/diagnostics` |
| `@accelerate/errors-core` | `@acceleratorsdk/core/errors` |
| `@accelerate/eslint-config` | `@acceleratorsdk/tooling/eslint` |
| `@accelerate/events-core` | `@acceleratorsdk/messaging/events` |
| `@accelerate/events-memory` | `@acceleratorsdk/messaging/events/memory` |
| `@accelerate/events-postgres` | `@acceleratorsdk/messaging/events/postgres` |
| `@accelerate/events-redis` | `@acceleratorsdk/messaging/events/redis` |
| `@accelerate/feature-flags-core` | `@acceleratorsdk/config/flags` |
| `@accelerate/feature-flags-memory` | `@acceleratorsdk/config/flags/memory` |
| `@accelerate/feature-flags-postgres` | `@acceleratorsdk/config/flags/postgres` |
| `@accelerate/forms-angular` | `@acceleratorsdk/angular/forms` |
| `@accelerate/forms-core` | `@acceleratorsdk/ui/forms` |
| `@accelerate/forms-react` | `@acceleratorsdk/react/forms` |
| `@accelerate/health-core` | `@acceleratorsdk/observability/health` |
| `@accelerate/health-node` | `@acceleratorsdk/observability/health/node` |
| `@accelerate/http-angular` | `@acceleratorsdk/angular/http` |
| `@accelerate/http-client` | `@acceleratorsdk/http/client` |
| `@accelerate/http-core` | `@acceleratorsdk/http/core` |
| `@accelerate/http-node` | `@acceleratorsdk/http/node` |
| `@accelerate/http-react` | `@acceleratorsdk/react/http` |
| `@accelerate/idempotency-core` | `@acceleratorsdk/data/idempotency` |
| `@accelerate/idempotency-memory` | `@acceleratorsdk/data/idempotency/memory` |
| `@accelerate/idempotency-postgres` | `@acceleratorsdk/data/idempotency/postgres` |
| `@accelerate/jobs-core` | `@acceleratorsdk/messaging/jobs` |
| `@accelerate/jobs-postgres` | `@acceleratorsdk/messaging/jobs/postgres` |
| `@accelerate/jobs-postgres/testing` | `@acceleratorsdk/messaging/jobs/postgres/testing` |
| `@accelerate/locking-core` | `@acceleratorsdk/data/locking` |
| `@accelerate/locking-memory` | `@acceleratorsdk/data/locking/memory` |
| `@accelerate/locking-postgres` | `@acceleratorsdk/data/locking/postgres` |
| `@accelerate/logging-angular` | `@acceleratorsdk/angular/logging` |
| `@accelerate/logging-core` | `@acceleratorsdk/observability/logging` |
| `@accelerate/logging-node` | `@acceleratorsdk/observability/logging/node` |
| `@accelerate/logging-otel` | `@acceleratorsdk/observability/logging/otel` |
| `@accelerate/logging-react` | `@acceleratorsdk/react/logging` |
| `@accelerate/metrics-core` | `@acceleratorsdk/observability/metrics` |
| `@accelerate/metrics-otel` | `@acceleratorsdk/observability/metrics/otel` |
| `@accelerate/migrations-core` | `@acceleratorsdk/data/migrations` |
| `@accelerate/migrations-postgres` | `@acceleratorsdk/data/migrations/postgres` |
| `@accelerate/notifications-core` | `@acceleratorsdk/ui/notifications` |
| `@accelerate/outbox-core` | `@acceleratorsdk/messaging/outbox` |
| `@accelerate/outbox-postgres` | `@acceleratorsdk/messaging/outbox/postgres` |
| `@accelerate/rate-limit-core` | `@acceleratorsdk/http/rate-limit` |
| `@accelerate/rate-limit-memory` | `@acceleratorsdk/http/rate-limit/memory` |
| `@accelerate/rate-limit-postgres` | `@acceleratorsdk/http/rate-limit/postgres` |
| `@accelerate/rate-limit-redis` | `@acceleratorsdk/http/rate-limit/redis` |
| `@accelerate/resilience-core` | `@acceleratorsdk/http/resilience` |
| `@accelerate/scheduler-core` | `@acceleratorsdk/messaging/scheduler` |
| `@accelerate/scheduler-postgres` | `@acceleratorsdk/messaging/scheduler/postgres` |
| `@accelerate/secrets-core` | `@acceleratorsdk/config/secrets` |
| `@accelerate/security-core` | `@acceleratorsdk/identity/security` |
| `@accelerate/state-angular` | `@acceleratorsdk/angular/state` |
| `@accelerate/state-core` | `@acceleratorsdk/ui/state` |
| `@accelerate/state-react` | `@acceleratorsdk/react/state` |
| `@accelerate/tables-angular` | `@acceleratorsdk/angular/tables` |
| `@accelerate/tables-core` | `@acceleratorsdk/ui/tables` |
| `@accelerate/tables-react` | `@acceleratorsdk/react/tables` |
| `@accelerate/testing-architecture` | `@acceleratorsdk/testing/architecture` |
| `@accelerate/testing-contracts` | `@acceleratorsdk/testing/contracts` |
| `@accelerate/testing-core` | `@acceleratorsdk/testing/core` |
| `@accelerate/testing-fixtures` | `@acceleratorsdk/testing/fixtures` |
| `@accelerate/testing-http` | `@acceleratorsdk/testing/http` |
| `@accelerate/testing-postgres` | `@acceleratorsdk/testing/postgres` |
| `@accelerate/time-core` | `@acceleratorsdk/core/time` |
| `@accelerate/tooling-ast` | `@acceleratorsdk/tooling/ast` |
| `@accelerate/tooling-core` | `@acceleratorsdk/tooling/core` |
| `@accelerate/tooling-patches` | `@acceleratorsdk/tooling/patches` |
| `@accelerate/tooling-project` | `@acceleratorsdk/tooling/project` |
| `@accelerate/tooling-registry` | `@acceleratorsdk/tooling/registry` |
| `@accelerate/tracing-core` | `@acceleratorsdk/observability/tracing` |
| `@accelerate/tracing-otel` | `@acceleratorsdk/observability/tracing/otel` |
| `@accelerate/transactions` | `@acceleratorsdk/data/transactions` |
| `@accelerate/typescript-config/base.json` | `@acceleratorsdk/tooling/tsconfig/base.json` |
| `@accelerate/typescript-config/library.json` | `@acceleratorsdk/tooling/tsconfig/library.json` |
| `@accelerate/validation-core` | `@acceleratorsdk/core/validation` |
| `@accelerate/workflows-core` | `@acceleratorsdk/messaging/workflows` |
| `@accelerate/workflows-memory` | `@acceleratorsdk/messaging/workflows/memory` |
| `@accelerate/workflows-postgres` | `@acceleratorsdk/messaging/workflows/postgres` |
| `@accelerate/sdk` | `@acceleratorsdk/sdk` |
| `@accelerate/sdk/catalog.json` | `@acceleratorsdk/sdk/catalog.json` |
| `@accelerate/core` | `@acceleratorsdk/core` |
| `@accelerate/core/decimal` | `@acceleratorsdk/core/decimal` |
| `@accelerate/core/errors` | `@acceleratorsdk/core/errors` |
| `@accelerate/core/state-machine` | `@acceleratorsdk/core/state-machine` |
| `@accelerate/core/time` | `@acceleratorsdk/core/time` |
| `@accelerate/core/validation` | `@acceleratorsdk/core/validation` |
| `@accelerate/identity` | `@acceleratorsdk/identity` |
| `@accelerate/identity/api-keys` | `@acceleratorsdk/identity/api-keys` |
| `@accelerate/identity/api-keys/postgres` | `@acceleratorsdk/identity/api-keys/postgres` |
| `@accelerate/identity/api-keys/service` | `@acceleratorsdk/identity/api-keys/service` |
| `@accelerate/identity/audit` | `@acceleratorsdk/identity/audit` |
| `@accelerate/identity/audit/integrity` | `@acceleratorsdk/identity/audit/integrity` |
| `@accelerate/identity/audit/postgres` | `@acceleratorsdk/identity/audit/postgres` |
| `@accelerate/identity/audit/postgres/integrity` | `@acceleratorsdk/identity/audit/postgres/integrity` |
| `@accelerate/identity/authentication` | `@acceleratorsdk/identity/authentication` |
| `@accelerate/identity/authentication/node` | `@acceleratorsdk/identity/authentication/node` |
| `@accelerate/identity/authentication/oauth` | `@acceleratorsdk/identity/authentication/oauth` |
| `@accelerate/identity/authentication/oidc` | `@acceleratorsdk/identity/authentication/oidc` |
| `@accelerate/identity/authentication/postgres` | `@acceleratorsdk/identity/authentication/postgres` |
| `@accelerate/identity/authentication/postgres/external` | `@acceleratorsdk/identity/authentication/postgres/external` |
| `@accelerate/identity/authorization` | `@acceleratorsdk/identity/authorization` |
| `@accelerate/identity/authorization/postgres` | `@acceleratorsdk/identity/authorization/postgres` |
| `@accelerate/identity/authorization/postgres/admin` | `@acceleratorsdk/identity/authorization/postgres/admin` |
| `@accelerate/identity/authorization/postgres/scoped` | `@acceleratorsdk/identity/authorization/postgres/scoped` |
| `@accelerate/identity/authorization/scoped` | `@acceleratorsdk/identity/authorization/scoped` |
| `@accelerate/identity/security` | `@acceleratorsdk/identity/security` |
| `@accelerate/http` | `@acceleratorsdk/http` |
| `@accelerate/http/client` | `@acceleratorsdk/http/client` |
| `@accelerate/http/core` | `@acceleratorsdk/http/core` |
| `@accelerate/http/node` | `@acceleratorsdk/http/node` |
| `@accelerate/http/openapi` | `@acceleratorsdk/http/openapi` |
| `@accelerate/http/rate-limit` | `@acceleratorsdk/http/rate-limit` |
| `@accelerate/http/rate-limit/memory` | `@acceleratorsdk/http/rate-limit/memory` |
| `@accelerate/http/rate-limit/postgres` | `@acceleratorsdk/http/rate-limit/postgres` |
| `@accelerate/http/rate-limit/redis` | `@acceleratorsdk/http/rate-limit/redis` |
| `@accelerate/http/resilience` | `@acceleratorsdk/http/resilience` |
| `@accelerate/http/streaming` | `@acceleratorsdk/http/streaming` |
| `@accelerate/http/streaming/memory` | `@acceleratorsdk/http/streaming/memory` |
| `@accelerate/http/streaming/websocket` | `@acceleratorsdk/http/streaming/websocket` |
| `@accelerate/data` | `@acceleratorsdk/data` |
| `@accelerate/data/cache` | `@acceleratorsdk/data/cache` |
| `@accelerate/data/cache/memory` | `@acceleratorsdk/data/cache/memory` |
| `@accelerate/data/cache/redis` | `@acceleratorsdk/data/cache/redis` |
| `@accelerate/data/core` | `@acceleratorsdk/data/core` |
| `@accelerate/data/document-ingestion` | `@acceleratorsdk/data/document-ingestion` |
| `@accelerate/data/document-ingestion/postgres` | `@acceleratorsdk/data/document-ingestion/postgres` |
| `@accelerate/data/experiments` | `@acceleratorsdk/data/experiments` |
| `@accelerate/data/experiments/postgres` | `@acceleratorsdk/data/experiments/postgres` |
| `@accelerate/data/idempotency` | `@acceleratorsdk/data/idempotency` |
| `@accelerate/data/idempotency/memory` | `@acceleratorsdk/data/idempotency/memory` |
| `@accelerate/data/idempotency/postgres` | `@acceleratorsdk/data/idempotency/postgres` |
| `@accelerate/data/ledger` | `@acceleratorsdk/data/ledger` |
| `@accelerate/data/ledger/memory` | `@acceleratorsdk/data/ledger/memory` |
| `@accelerate/data/ledger/postgres` | `@acceleratorsdk/data/ledger/postgres` |
| `@accelerate/data/locking` | `@acceleratorsdk/data/locking` |
| `@accelerate/data/locking/memory` | `@acceleratorsdk/data/locking/memory` |
| `@accelerate/data/locking/postgres` | `@acceleratorsdk/data/locking/postgres` |
| `@accelerate/data/migrations` | `@acceleratorsdk/data/migrations` |
| `@accelerate/data/migrations/postgres` | `@acceleratorsdk/data/migrations/postgres` |
| `@accelerate/data/postgres` | `@acceleratorsdk/data/postgres` |
| `@accelerate/data/prisma` | `@acceleratorsdk/data/prisma` |
| `@accelerate/data/provenance` | `@acceleratorsdk/data/provenance` |
| `@accelerate/data/provenance/postgres` | `@acceleratorsdk/data/provenance/postgres` |
| `@accelerate/data/search` | `@acceleratorsdk/data/search` |
| `@accelerate/data/search/memory` | `@acceleratorsdk/data/search/memory` |
| `@accelerate/data/search/postgres` | `@acceleratorsdk/data/search/postgres` |
| `@accelerate/data/sqlserver` | `@acceleratorsdk/data/sqlserver` |
| `@accelerate/data/storage` | `@acceleratorsdk/data/storage` |
| `@accelerate/data/storage/memory` | `@acceleratorsdk/data/storage/memory` |
| `@accelerate/data/storage/s3` | `@acceleratorsdk/data/storage/s3` |
| `@accelerate/data/time-series` | `@acceleratorsdk/data/time-series` |
| `@accelerate/data/time-series/postgres` | `@acceleratorsdk/data/time-series/postgres` |
| `@accelerate/data/transactions` | `@acceleratorsdk/data/transactions` |
| `@accelerate/messaging` | `@acceleratorsdk/messaging` |
| `@accelerate/messaging/events` | `@acceleratorsdk/messaging/events` |
| `@accelerate/messaging/events/memory` | `@acceleratorsdk/messaging/events/memory` |
| `@accelerate/messaging/events/postgres` | `@acceleratorsdk/messaging/events/postgres` |
| `@accelerate/messaging/events/redis` | `@acceleratorsdk/messaging/events/redis` |
| `@accelerate/messaging/jobs` | `@acceleratorsdk/messaging/jobs` |
| `@accelerate/messaging/jobs/postgres` | `@acceleratorsdk/messaging/jobs/postgres` |
| `@accelerate/messaging/jobs/postgres/testing` | `@acceleratorsdk/messaging/jobs/postgres/testing` |
| `@accelerate/messaging/notifications` | `@acceleratorsdk/messaging/notifications` |
| `@accelerate/messaging/notifications/email` | `@acceleratorsdk/messaging/notifications/email` |
| `@accelerate/messaging/notifications/postgres` | `@acceleratorsdk/messaging/notifications/postgres` |
| `@accelerate/messaging/notifications/webhook` | `@acceleratorsdk/messaging/notifications/webhook` |
| `@accelerate/messaging/outbox` | `@acceleratorsdk/messaging/outbox` |
| `@accelerate/messaging/outbox/postgres` | `@acceleratorsdk/messaging/outbox/postgres` |
| `@accelerate/messaging/scheduler` | `@acceleratorsdk/messaging/scheduler` |
| `@accelerate/messaging/scheduler/postgres` | `@acceleratorsdk/messaging/scheduler/postgres` |
| `@accelerate/messaging/workflows` | `@acceleratorsdk/messaging/workflows` |
| `@accelerate/messaging/workflows/memory` | `@acceleratorsdk/messaging/workflows/memory` |
| `@accelerate/messaging/workflows/postgres` | `@acceleratorsdk/messaging/workflows/postgres` |
| `@accelerate/observability` | `@acceleratorsdk/observability` |
| `@accelerate/observability/diagnostics` | `@acceleratorsdk/observability/diagnostics` |
| `@accelerate/observability/health` | `@acceleratorsdk/observability/health` |
| `@accelerate/observability/health/node` | `@acceleratorsdk/observability/health/node` |
| `@accelerate/observability/logging` | `@acceleratorsdk/observability/logging` |
| `@accelerate/observability/logging/node` | `@acceleratorsdk/observability/logging/node` |
| `@accelerate/observability/logging/otel` | `@acceleratorsdk/observability/logging/otel` |
| `@accelerate/observability/metrics` | `@acceleratorsdk/observability/metrics` |
| `@accelerate/observability/metrics/otel` | `@acceleratorsdk/observability/metrics/otel` |
| `@accelerate/observability/tracing` | `@acceleratorsdk/observability/tracing` |
| `@accelerate/observability/tracing/otel` | `@acceleratorsdk/observability/tracing/otel` |
| `@accelerate/config` | `@acceleratorsdk/config` |
| `@accelerate/config/config` | `@acceleratorsdk/config/config` |
| `@accelerate/config/config/node` | `@acceleratorsdk/config/config/node` |
| `@accelerate/config/flags` | `@acceleratorsdk/config/flags` |
| `@accelerate/config/flags/memory` | `@acceleratorsdk/config/flags/memory` |
| `@accelerate/config/flags/postgres` | `@acceleratorsdk/config/flags/postgres` |
| `@accelerate/config/secrets` | `@acceleratorsdk/config/secrets` |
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
| `@accelerate/ai` | `@acceleratorsdk/ai` |
| `@accelerate/ai/agents` | `@acceleratorsdk/ai/agents` |
| `@accelerate/ai/agents/durable` | `@acceleratorsdk/ai/agents/durable` |
| `@accelerate/ai/core` | `@acceleratorsdk/ai/core` |
| `@accelerate/ai/evaluation` | `@acceleratorsdk/ai/evaluation` |
| `@accelerate/ai/gateway` | `@acceleratorsdk/ai/gateway` |
| `@accelerate/ai/prompts` | `@acceleratorsdk/ai/prompts` |
| `@accelerate/ai/structured` | `@acceleratorsdk/ai/structured` |
| `@accelerate/ai/tools` | `@acceleratorsdk/ai/tools` |
| `@accelerate/ai/usage` | `@acceleratorsdk/ai/usage` |
| `@accelerate/ai/usage/budgets` | `@acceleratorsdk/ai/usage/budgets` |
| `@accelerate/ai/usage/postgres` | `@acceleratorsdk/ai/usage/postgres` |
| `@accelerate/testing` | `@acceleratorsdk/testing` |
| `@accelerate/testing/architecture` | `@acceleratorsdk/testing/architecture` |
| `@accelerate/testing/contracts` | `@acceleratorsdk/testing/contracts` |
| `@accelerate/testing/core` | `@acceleratorsdk/testing/core` |
| `@accelerate/testing/fixtures` | `@acceleratorsdk/testing/fixtures` |
| `@accelerate/testing/http` | `@acceleratorsdk/testing/http` |
| `@accelerate/testing/postgres` | `@acceleratorsdk/testing/postgres` |
| `@accelerate/tooling` | `@acceleratorsdk/tooling` |
| `@accelerate/tooling/ast` | `@acceleratorsdk/tooling/ast` |
| `@accelerate/tooling/core` | `@acceleratorsdk/tooling/core` |
| `@accelerate/tooling/create` | `@acceleratorsdk/tooling/create` |
| `@accelerate/tooling/eslint` | `@acceleratorsdk/tooling/eslint` |
| `@accelerate/tooling/patches` | `@acceleratorsdk/tooling/patches` |
| `@accelerate/tooling/project` | `@acceleratorsdk/tooling/project` |
| `@accelerate/tooling/registry` | `@acceleratorsdk/tooling/registry` |
| `@accelerate/tooling/tsconfig/base.json` | `@acceleratorsdk/tooling/tsconfig/base.json` |
| `@accelerate/tooling/tsconfig/library.json` | `@acceleratorsdk/tooling/tsconfig/library.json` |
