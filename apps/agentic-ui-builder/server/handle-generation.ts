import process from 'node:process';
import { ModelError } from '@accelerate/ai/core';
import { parsePage, requestSchema } from '../shared/page.ts';
import { createPageGenerator, openAiProvider, ResponsesApiError } from './generate.ts';

export async function handleGeneration(
  input: unknown,
  oidcToken?: string,
  env: typeof process.env = process.env,
): Promise<Response> {
  const request = requestSchema.safeParse(input);
  if (!request.success) {
    return Response.json({ error: 'The page builder request is invalid.' }, { status: 400 });
  }
  try {
    if (request.data.currentYaml !== null) parsePage(request.data.currentYaml);
  } catch {
    return Response.json({ error: 'The current page definition is invalid.' }, { status: 400 });
  }

  const directKey = env.OPENAI_API_KEY;
  const gatewayToken = env.AI_GATEWAY_API_KEY || oidcToken || env.VERCEL_OIDC_TOKEN;
  const token = directKey || gatewayToken;
  if (!token) {
    return Response.json({ error: 'No model credentials are configured. Set OPENAI_API_KEY for local development.' }, { status: 503 });
  }

  const model = env.OPENAI_MODEL || 'gpt-4.1-mini';
  const provider = directKey
    ? openAiProvider(token)
    : openAiProvider(token, fetch, 'https://ai-gateway.vercel.sh/v1/responses');
  const modelId = directKey ? model : env.AI_GATEWAY_MODEL || `openai/${model}`;
  try {
    return Response.json(await createPageGenerator(provider, modelId)(request.data));
  } catch (error) {
    console.error(error instanceof ModelError ? error.message : error instanceof Error ? error.name : 'Generation error');
    if (!directKey && error instanceof ResponsesApiError && error.code === 'customer_verification_required') {
      return Response.json({
        error: 'Live generation requires customer verification in the Vercel team’s AI Gateway settings.',
      }, { status: 503 });
    }
    return Response.json({ error: 'The AI could not return a valid response. Try your prompt again.' }, { status: 502 });
  }
}
