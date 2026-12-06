# Accelerate Ai

Model gateways, prompts, structured output, agents and evaluation.

Install with `npm install @acceleratorsdk/ai`. See the [Accelerate SDK catalog](https://www.npmjs.com/package/@acceleratorsdk/sdk) for the other packages.

See [persistent AI usage and budget enforcement](https://github.com/archubbuck/accelerate/blob/main/docs/ai-budgets.md) for guarded gateway and agent calls. See [structured generation and recovery](https://github.com/archubbuck/accelerate/blob/main/docs/structured-output.md) for schema-constrained output. See [durable agent execution](https://github.com/archubbuck/accelerate/blob/main/docs/durable-agents.md) for checkpointed model and tool activities.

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
