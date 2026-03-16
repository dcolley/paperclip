export const type = "mastra";
export const label = "Mastra Agent";

export const models: { id: string; label: string }[] = [];

export const agentConfigurationDoc = `# mastra agent configuration

Adapter: mastra

Use when:
- You want Paperclip to invoke a Mastra agent over its HTTP client API.
- Your agent is registered in a Mastra server and exposed via the Mastra SDK.

Don't use when:
- Your Mastra server is not reachable from the Paperclip server.
- You need local CLI-based execution (use claude_local instead).

Core fields:
- url (string, required): Mastra server base URL (e.g. http://localhost:4111)
- mastraAgentId (string, required): Agent ID registered in the Mastra instance
- apiKey (string, optional): Bearer token for authenticated Mastra servers
- model (string, optional): Model identifier for cost tracking (actual model is configured on the Mastra agent)
- promptTemplate (string, optional): Prompt template with {{ variable }} substitution
- useStreaming (boolean, optional): Use SSE streaming (default true); set false for generate()
- threadStrategy (string, optional): How conversation threads map to Mastra threadIds: per_agent (default), per_issue, per_run

Operational fields:
- timeoutSec (number, optional): run timeout in seconds (default 0 = no timeout)
- graceSec (number, optional): grace period in seconds (default 15)
- workspaceRuntime (object, optional): workspace runtime service intents
`;
