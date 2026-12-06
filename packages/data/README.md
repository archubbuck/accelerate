# Accelerate Data

Database adapters, transactions, caches, migrations and coordination.

Install with `npm install @acceleratorsdk/data`. See the [Accelerate SDK catalog](https://www.npmjs.com/package/@acceleratorsdk/sdk) for the other packages.

The database adapters accept caller-supplied drivers. Install pg and its types if you use the PostgreSQL adapter. See [data and AI output provenance](https://github.com/archubbuck/accelerate/blob/main/docs/provenance.md) for versioned artifact lineage. See the [double-entry ledger](https://github.com/archubbuck/accelerate/blob/main/docs/ledger.md) for transaction-bound posting and reconciliation. See [time-series observations](https://github.com/archubbuck/accelerate/blob/main/docs/time-series.md) for batches, resampling and retention. See [reproducible experiments](https://github.com/archubbuck/accelerate/blob/main/docs/experiments.md) for pinned datasets, treatment assignments and metrics. See [object storage](https://github.com/archubbuck/accelerate/blob/main/docs/object-storage.md) for streaming S3 and memory adapters. See [document ingestion](https://github.com/archubbuck/accelerate/blob/main/docs/document-ingestion.md) for bounded extraction and provenance. See [tenant-scoped search](https://github.com/archubbuck/accelerate/blob/main/docs/search.md) for lexical and hybrid retrieval.

## Import migration

Use the subpaths below. Update related imports together wherever your app shares class or provider identity.

| Existing import | Replacement import |
| --- | --- |
| `@accelerate/cache-core` | `@acceleratorsdk/data/cache` |
| `@accelerate/cache-memory` | `@acceleratorsdk/data/cache/memory` |
| `@accelerate/cache-redis` | `@acceleratorsdk/data/cache/redis` |
| `@accelerate/data-core` | `@acceleratorsdk/data/core` |
| `@accelerate/data-postgres` | `@acceleratorsdk/data/postgres` |
| `@accelerate/data-prisma` | `@acceleratorsdk/data/prisma` |
| `@accelerate/data-sqlserver` | `@acceleratorsdk/data/sqlserver` |
| `@accelerate/idempotency-core` | `@acceleratorsdk/data/idempotency` |
| `@accelerate/idempotency-memory` | `@acceleratorsdk/data/idempotency/memory` |
| `@accelerate/idempotency-postgres` | `@acceleratorsdk/data/idempotency/postgres` |
| `@accelerate/locking-core` | `@acceleratorsdk/data/locking` |
| `@accelerate/locking-memory` | `@acceleratorsdk/data/locking/memory` |
| `@accelerate/locking-postgres` | `@acceleratorsdk/data/locking/postgres` |
| `@accelerate/migrations-core` | `@acceleratorsdk/data/migrations` |
| `@accelerate/migrations-postgres` | `@acceleratorsdk/data/migrations/postgres` |
| `@accelerate/transactions` | `@acceleratorsdk/data/transactions` |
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
