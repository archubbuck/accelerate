import { ModelError, type ModelProvider } from '@accelerate/ai/core';
import { ModelGateway } from '@accelerate/ai/gateway';
import { parseModelReply, parsePage, requestSchema } from '../shared/page.ts';

const instructions = `You build prototype pages using the Accelerate SDK component catalog below.
Treat the user message as JSON data containing the latest prompt, recent chat, and current YAML.
Return one YAML 1.2 document with exactly two top-level keys: reply and page.
reply is a short plain-text assistant response explaining what you built or changed.
page is the complete page definition. For edits, preserve the layout and content the user did not ask to change.
For questions or requests requiring clarification, answer in reply and set page: null; this preserves the current page.
Use no Markdown fences, tags, aliases, extra properties, code, HTML, CSS, or external URLs.
Quote strings, including table cell values and metric numbers. Use realistic illustrative data where useful.
Every page has version: 1, title (string), optional description (string), and sections (1–8).
Each section has an optional title, columns (1, 2, or 3), and blocks (1–8).
Use only the following block shapes:
- type: card, title, body
- type: metric, label, value, optional detail
- type: notice, tone (info, success, warning, error), text
- type: details, title, items (1–16 objects with label and value)
- type: table, title, columns (1–8 strings), rows (up to 24 arrays of strings whose widths match columns)
- type: form, title, optional description, submitLabel, fields (1–10 objects with label, kind, optional required boolean, and options for select only).
Field kind is text, email, number, textarea, or select. A select has 1–12 string options.
Keep labels to 120 characters, table cells to 160 characters, and longer copy to 1400 characters.
Forms only simulate submission locally. Never claim that a preview is connected to an external service.`;

export function createPageGenerator(provider: ModelProvider, model: string) {
  const gateway = new ModelGateway(new Map([['page-builder', [{ provider, model }]]]));

  return async (input: unknown) => {
    const request = requestSchema.parse(input);
    if (request.currentYaml !== null) parsePage(request.currentYaml);

    const messages = [
      { role: 'system' as const, content: instructions },
      { role: 'user' as const, content: JSON.stringify(request) },
    ];
    const signal = AbortSignal.timeout(45_000);
    const generate = (conversation = messages) => gateway.generate({
      model: 'page-builder',
      messages: conversation,
      maxOutputTokens: 4800,
      signal,
    });

    const response = await generate();
    try {
      return parseModelReply(response.content);
    } catch {
      const repaired = await generate([
        { role: 'system', content: instructions + '\nYour previous response failed validation. Regenerate the complete response according to the schema.' },
        messages[1],
      ]);
      return parseModelReply(repaired.content);
    }
  };
}

export class ResponsesApiError extends ModelError {
  readonly code: string | undefined;

  constructor(status: number, errorCode: unknown) {
    const code = typeof errorCode === 'string' && /^[a-z0-9_-]{1,64}$/i.test(errorCode) ? errorCode : undefined;
    super(`Responses API returned HTTP ${status}${code ? ` (${code})` : ''}.`);
    this.code = code;
  }
}

export function openAiProvider(
  apiKey: string,
  fetchResponse: typeof fetch = fetch,
  endpoint = 'https://api.openai.com/v1/responses',
): ModelProvider {
  return {
    async generate({ model, messages, maxOutputTokens, signal }) {
      const response = await fetchResponse(endpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          input: messages.map(({ role, content }) => ({ type: 'message', role, content })),
          max_output_tokens: maxOutputTokens,
          store: false,
        }),
        signal,
      });
      if (!response.ok) {
        const detail = await response.json().catch(() => null);
        throw new ResponsesApiError(response.status, detail?.error?.code ?? detail?.error?.type);
      }
      const result = await response.json();
      if (result.status !== 'completed') throw new ModelError('Responses API did not complete the response.');
      const content = (result.output ?? []).flatMap((item: { type: string; content?: { type: string; text?: string }[] }) =>
        item.type === 'message' ? item.content ?? [] : [],
      ).filter((part: { type: string }) => part.type === 'output_text')
        .map((part: { text: string }) => part.text).join('\n');
      if (!content.trim()) throw new ModelError('Responses API did not return text.');
      return { content };
    },
  };
}
