# Accelerate Messaging

Events, jobs, workflows, scheduling and transactional outbox.

Install with `npm install @acceleratorsdk/messaging`. See the [Accelerate SDK catalog](https://www.npmjs.com/package/@acceleratorsdk/sdk) for the other packages.

See [durable notification delivery](https://github.com/archubbuck/accelerate/blob/main/docs/notification-delivery.md) for email, signed webhooks and PostgreSQL job state.

## Import migration

Use the subpaths below. Update related imports together wherever your app shares class or provider identity.

| Existing import | Replacement import |
| --- | --- |
| `@accelerate/events-core` | `@acceleratorsdk/messaging/events` |
| `@accelerate/events-memory` | `@acceleratorsdk/messaging/events/memory` |
| `@accelerate/events-postgres` | `@acceleratorsdk/messaging/events/postgres` |
| `@accelerate/events-redis` | `@acceleratorsdk/messaging/events/redis` |
| `@accelerate/jobs-core` | `@acceleratorsdk/messaging/jobs` |
| `@accelerate/jobs-postgres` | `@acceleratorsdk/messaging/jobs/postgres` |
| `@accelerate/jobs-postgres/testing` | `@acceleratorsdk/messaging/jobs/postgres/testing` |
| `@accelerate/outbox-core` | `@acceleratorsdk/messaging/outbox` |
| `@accelerate/outbox-postgres` | `@acceleratorsdk/messaging/outbox/postgres` |
| `@accelerate/scheduler-core` | `@acceleratorsdk/messaging/scheduler` |
| `@accelerate/scheduler-postgres` | `@acceleratorsdk/messaging/scheduler/postgres` |
| `@accelerate/workflows-core` | `@acceleratorsdk/messaging/workflows` |
| `@accelerate/workflows-memory` | `@acceleratorsdk/messaging/workflows/memory` |
| `@accelerate/workflows-postgres` | `@acceleratorsdk/messaging/workflows/postgres` |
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
