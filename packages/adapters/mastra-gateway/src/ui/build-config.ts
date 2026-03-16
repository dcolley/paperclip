import type { CreateConfigValues } from "@paperclipai/adapter-utils";

function parseJsonObject(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed))
      return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Convert form values from the Paperclip UI into an adapterConfig record
 * persisted on the agent. The server-side `execute()` reads these fields
 * when constructing the MastraClient.
 */
export function buildMastraGatewayConfig(
  v: CreateConfigValues,
): Record<string, unknown> {
  const ac: Record<string, unknown> = {};

  // --- required ---
  if (v.url) ac.url = v.url;

  // mastraAgentId is stashed inside the "args" field by the ConfigFields
  // component (it reuses the generic form slot).
  if (v.args) ac.mastraAgentId = v.args.trim();

  // --- optional ---
  if (v.model) ac.model = v.model;
  if (v.promptTemplate) ac.promptTemplate = v.promptTemplate;

  // Gateway defaults
  ac.injectHeartbeatProcedure = true;
  ac.injectPaperclipSkill = true;

  // Timeouts
  ac.timeoutSec = 0;
  ac.graceSec = 15;

  // Runtime services
  const runtimeServices = parseJsonObject(v.runtimeServicesJson ?? "");
  if (runtimeServices && Array.isArray(runtimeServices.services)) {
    ac.workspaceRuntime = runtimeServices;
  }

  return ac;
}
