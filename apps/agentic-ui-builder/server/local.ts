import { fileURLToPath } from 'node:url';
import express from 'express';
import { handleGeneration } from './handle-generation.ts';

const app = express();
app.disable('x-powered-by');

app.post('/api/generate', express.json({ limit: '256kb' }), async (req, res) => {
  const result = await handleGeneration(req.body);
  res.status(result.status).json(await result.json());
});

app.use(express.static(fileURLToPath(new URL('../dist/agentic-ui-builder/browser', import.meta.url))));
const port = Number(process.env.PORT || '4311');
app.listen(port, '127.0.0.1', () => console.log(`UI Builder is available at http://127.0.0.1:${port}`));
