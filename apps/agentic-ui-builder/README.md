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

## How it works

The server uses the Accelerate SDK model gateway to send the prompt, recent conversation, and current YAML to the OpenAI Responses API. The model can propose a full page revision or ask a question in chat. A shared schema validates YAML before the app renders or saves it.

The catalog consists of the Accelerate UI page header, cards, metrics, notices, detail lists, tables, and form controls. Sections can arrange components in one to three columns. Generated text is rendered as plain text. Preview forms use native validation and simulate submission in the browser.

The server binds to loopback for this local demo. It does not persist pages or conversations. Prompts, recent chat, and current YAML are sent to OpenAI to generate each response. A hosted version would need authentication and request limits for its model endpoint.

Run `npm test`, `npm run typecheck`, and `npm run build` to verify the demo.
