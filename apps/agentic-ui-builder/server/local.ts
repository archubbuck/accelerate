import { fileURLToPath } from 'node:url';
import express from 'express';
import { parsePage, requestSchema } from '../shared/page.ts';
import { createPageGenerator, openAiProvider } from './generate.ts';

const apiKey = process.env.OPENAI_API_KEY;
const generate = apiKey && createPageGenerator(openAiProvider(apiKey), process.env.OPENAI_MODEL || 'gpt-4.1-mini');
const app = express();
app.disable('x-powered-by');

app.post('/api/generate', express.json({ limit: '256kb' }), async (req, res) => {
  const request = requestSchema.safeParse(req.body);
  if (!request.success) {
    res.status(400).json({ error: 'The page builder request is invalid.' });
    return;
  }
  try {
    if (request.data.currentYaml !== null) parsePage(request.data.currentYaml);
  } catch {
    res.status(400).json({ error: 'The current page definition is invalid.' });
    return;
  }
  if (!generate) {
    res.status(503).json({ error: 'Set OPENAI_API_KEY in the demo’s .env file and restart the server to generate pages.' });
    return;
  }
  try {
    res.json(await generate(request.data));
  } catch (error) {
    console.error(error instanceof Error ? error.name : 'Generation error');
    res.status(502).json({ error: 'The AI could not return a valid response. Try your prompt again.' });
  }
});

app.use(express.static(fileURLToPath(new URL('../dist/agentic-ui-builder/browser', import.meta.url))));
const port = Number(process.env.PORT || '4311');
app.listen(port, '127.0.0.1', () => console.log(`UI Builder is available at http://127.0.0.1:${port}`));
