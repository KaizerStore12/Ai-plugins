# RuStudio AI — Dark Edition (Multi-Model)

RuStudio AI includes:
- Mobile-friendly website chat.
- Node.js backend that keeps the AgentRouter API key server-side.
- Roblox Studio desktop companion plugin.
- Multi-model workflow: three specialist models run in parallel, then Astra synthesizes their results.

## Configure
Requires Node.js 20+.

```bash
npm install
cp .env.example .env
```

Set these values privately in `.env`:
- `AGENTROUTER_BASE_URL=https://agentrouter.org/v1`
- `AGENTROUTER_API_KEY=...`
- `AGENTROUTER_MODEL_ANALYSIS=gemini-4-karbon`
- `AGENTROUTER_MODEL_CODING=gemini-4-neon`
- `AGENTROUTER_MODEL_REVIEW=gemini-4-neon1`
- `AGENTROUTER_MODEL_SYNTHESIS=gpt-6.3-astra`
- `PLUGIN_ACCESS_TOKEN=...` (long random secret)

The model names above are copied from the labels visible in the screenshots. Confirm that AgentRouter accepts them as exact API model IDs in your account; dashboard display labels are not always identical to API IDs. You can edit each model variable independently.

The backend calls the OpenAI-compatible Chat Completions endpoint:
`POST {AGENTROUTER_BASE_URL}/chat/completions`
With the default base URL this becomes `https://agentrouter.org/v1/chat/completions`. AgentRouter documentation describes this endpoint and model selection in the request body. See [AgentRouter supported endpoints](https://github.com/theagentrouter/agent-router/blob/main/site/docs/capabilities/llm-integrations/supported-endpoints.md).

## Run locally
```bash
npm start
```
Open `http://localhost:3000`. To use the site from a phone, deploy it to an HTTPS Node.js host or expose the local server securely on your network.

## Deploy
Deploy the project to a Node.js hosting service. Add environment variables in the host dashboard. Do not commit `.env`, publish the API key, or put it in frontend JavaScript.

## Roblox Studio plugin
1. Deploy the backend and copy its HTTPS URL.
2. Edit `roblox-plugin/RuStudioAI.plugin.lua`.
3. Set `BACKEND_URL` to your deployed URL.
4. Set `PLUGIN_TOKEN` to the same value as `PLUGIN_ACCESS_TOKEN`.
5. Install/enable the local plugin in Roblox Studio desktop.
6. Enable HTTP requests for Studio plugins if Roblox Studio prompts for it.

The plugin can create a Script from the first fenced code block in the answer. Inspect generated code before running it. This plugin is a desktop companion; it does not turn a phone into the official Roblox Studio editor.

## Multi-model workflow
1. Karbon, Neon, and Neon1 are requested concurrently.
2. Astra receives their results and produces one final answer.
3. If a specialist fails, the remaining specialists can still be used.
4. If Astra fails, the backend returns the available specialist results rather than losing the response.

The four model IDs are configurable. Multi-model calls may consume more quota/credits than a single-model chat.

## Security notes
- Keep AgentRouter API key and plugin token private.
- Use HTTPS in production.
- Add user authentication before opening the website publicly. The included rate limit is basic abuse protection, not account authentication.
- Replace all example secrets before deployment.
