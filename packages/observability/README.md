# Accelerate Observability

Logging, metrics, tracing, diagnostics and health checks.

Install with `npm install @acceleratorsdk/observability`. See the [Accelerate SDK catalog](https://www.npmjs.com/package/@acceleratorsdk/sdk) for the other packages.

Install the OpenTelemetry API and API Logs peers for the corresponding adapters.

## Import migration

Use the subpaths below. Update related imports together wherever your app shares class or provider identity.

| Existing import | Replacement import |
| --- | --- |
| `@accelerate/diagnostics-core` | `@acceleratorsdk/observability/diagnostics` |
| `@accelerate/health-core` | `@acceleratorsdk/observability/health` |
| `@accelerate/health-node` | `@acceleratorsdk/observability/health/node` |
| `@accelerate/logging-core` | `@acceleratorsdk/observability/logging` |
| `@accelerate/logging-node` | `@acceleratorsdk/observability/logging/node` |
| `@accelerate/logging-otel` | `@acceleratorsdk/observability/logging/otel` |
| `@accelerate/metrics-core` | `@acceleratorsdk/observability/metrics` |
| `@accelerate/metrics-otel` | `@acceleratorsdk/observability/metrics/otel` |
| `@accelerate/tracing-core` | `@acceleratorsdk/observability/tracing` |
| `@accelerate/tracing-otel` | `@acceleratorsdk/observability/tracing/otel` |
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
