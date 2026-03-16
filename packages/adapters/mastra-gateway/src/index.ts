export const type = "mastra_gateway";
export const label = "Mastra Gateway";

export const models: { id: string; label: string }[] = [];

export const agentConfigurationDoc = `# mastra_gateway agent configuration

Adapter: mastra_gateway

Use when:
- You want Paperclip to invoke a Mastra agent over its HTTP client API with full heartbeat context.
- Your agent needs the complete Paperclip wake procedure (env vars, workflow steps, API endpoints) injected into each request.
- You want the Mastra agent to autonomously call back to the Paperclip API.

Don't use when:
- Your Mastra agent does not need Paperclip context (use the plain mastra adapter instead).
- Your Mastra server is not reachable from the Paperclip server.

Core fields:
- url (string, required): Mastra server base URL (e.g. http://localhost:4111)
- mastraAgentId (string, required): Agent ID registered in the Mastra instance
- apiKey (string, optional): Bearer token for authenticated Mastra servers
- model (string, optional): Model identifier for cost tracking (actual model is configured on the Mastra agent)
- promptTemplate (string, optional): Prompt template with {{ variable }} substitution
- useStreaming (boolean, optional): Use SSE streaming (default true); set false for generate()
- threadStrategy (string, optional): How conversation threads map to Mastra threadIds: per_agent (default), per_issue, per_run

Gateway fields:
- injectHeartbeatProcedure (boolean, optional): Inject the full Paperclip heartbeat procedure into the prompt (default true)
- injectPaperclipSkill (boolean, optional): Inject the Paperclip skill markdown into the prompt (default true)
- paperclipApiUrl (string, optional): Absolute Paperclip base URL override advertised in wake text

Operational fields:
- timeoutSec (number, optional): run timeout in seconds (default 0 = no timeout)
- graceSec (number, optional): grace period in seconds (default 15)
- workspaceRuntime (object, optional): workspace runtime service intents
`;
