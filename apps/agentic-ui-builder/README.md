# Accelerate UI Builder

An Angular demo for generating and revising pages in chat. Describe a page to the builder, then use the chat to change it. Switch to **YAML** to inspect or copy the definition. Reopen past pages from **Your pages**. Definitions and conversations are saved in local storage for the current browser and origin.

## Run locally

Use Node.js 24. Copy `.env.example` to `.env` and set `OPENAI_API_KEY`. The key stays in the local server process. `OPENAI_MODEL` optionally overrides the default model.

```sh
cd apps/agentic-ui-builder
npm ci
cp .env.example .env
# Set OPENAI_API_KEY in .env before starting the server.
npm run build
npm start
```

Open http://127.0.0.1:4311. For Angular live reload, keep `npm start` running and run `npm run dev` in a second terminal. Open http://127.0.0.1:4310. Angular forwards API requests to port 4311.

## Deploy to Vercel

Use `apps/agentic-ui-builder` as the project root. Vercel serves the Angular build and runs `/api/generate` as a Node.js function on the same domain. Keep Deployment Protection enabled for all deployments so only authorized users can send model requests.

Complete any customer verification requested in the team's AI Gateway dashboard. The function uses the project's Vercel OIDC token with AI Gateway and defaults to `openai/gpt-4.1-mini`. Set `AI_GATEWAY_MODEL` to change the Gateway model. An explicitly configured server-side `OPENAI_API_KEY` uses the OpenAI API directly.

## How it works

The server uses the Accelerate SDK model gateway to send the prompt, recent conversation, and current YAML to the Responses API through OpenAI or Vercel AI Gateway. The model can propose a full page revision or ask a question in chat. A shared schema validates YAML before the app renders or saves it.

The catalog consists of the Accelerate UI page header, cards, metrics, notices, detail lists, tables, and form controls. Sections can arrange components in one to three columns. Generated text is rendered as plain text. Preview forms use native validation and simulate submission in the browser.

The local server binds to loopback. The server does not persist pages or conversations. Prompts, recent chat, and current YAML are sent to the configured model provider to generate each response.

Run `npm test`, `npm run typecheck`, and `npm run build` to verify the demo.
