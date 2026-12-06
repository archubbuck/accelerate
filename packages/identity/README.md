# Accelerate Identity

Authentication, authorization, API keys and auditing.

Install with `npm install @acceleratorsdk/identity`. See the [Accelerate SDK catalog](https://www.npmjs.com/package/@acceleratorsdk/sdk) for the other packages.

Enforce authorization in your server. Install pg and its types for the pool-based PostgreSQL adapter. See the [OAuth and OpenID Connect guide](https://github.com/archubbuck/accelerate/blob/main/docs/oidc.md) for provider sign-in and session integration. See [tenant and resource authorization](https://github.com/archubbuck/accelerate/blob/main/docs/scoped-authorization.md) for scoped grants and UI snapshots. See [service principals and API keys](https://github.com/archubbuck/accelerate/blob/main/docs/service-principals.md) for machine authentication. See [audit integrity verification](https://github.com/archubbuck/accelerate/blob/main/docs/audit-integrity.md) for transaction-bound hash chains.

## Import migration

Use the subpaths below. Update related imports together wherever your app shares class or provider identity.

| Existing import | Replacement import |
| --- | --- |
| `@accelerate/api-keys` | `@acceleratorsdk/identity/api-keys` |
| `@accelerate/audit-core` | `@acceleratorsdk/identity/audit` |
| `@accelerate/audit-postgres` | `@acceleratorsdk/identity/audit/postgres` |
| `@accelerate/authentication-core` | `@acceleratorsdk/identity/authentication` |
| `@accelerate/authentication-node` | `@acceleratorsdk/identity/authentication/node` |
| `@accelerate/authentication-postgres` | `@acceleratorsdk/identity/authentication/postgres` |
| `@accelerate/authorization-core` | `@acceleratorsdk/identity/authorization` |
| `@accelerate/authorization-postgres` | `@acceleratorsdk/identity/authorization/postgres` |
| `@accelerate/authorization-postgres/admin` | `@acceleratorsdk/identity/authorization/postgres/admin` |
| `@accelerate/security-core` | `@acceleratorsdk/identity/security` |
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
