import type {
  AdapterEnvironmentCheck,
  AdapterEnvironmentTestContext,
  AdapterEnvironmentTestResult,
} from "@paperclipai/adapter-utils";
import { asString, parseObject } from "@paperclipai/adapter-utils/server-utils";
import { MastraClient } from "@mastra/client-js";

function summarizeStatus(
  checks: AdapterEnvironmentCheck[],
): AdapterEnvironmentTestResult["status"] {
  if (checks.some((check) => check.level === "error")) return "fail";
  if (checks.some((check) => check.level === "warn")) return "warn";
  return "pass";
}

export async function testEnvironment(
  ctx: AdapterEnvironmentTestContext,
): Promise<AdapterEnvironmentTestResult> {
  const checks: AdapterEnvironmentCheck[] = [];
  const config = parseObject(ctx.config);

  const url = asString(config.url, "").trim();
  const mastraAgentId = asString(config.mastraAgentId, "").trim();
  const apiKey = asString(config.apiKey, "").trim();

  // Check URL
  if (!url) {
    checks.push({
      code: "mastra_gateway_url_missing",
      level: "error",
      message: "Mastra gateway adapter requires a server URL.",
      hint: "Set adapterConfig.url to your Mastra server base URL (e.g. http://localhost:4111).",
    });
    return {
      adapterType: ctx.adapterType,
      status: summarizeStatus(checks),
      checks,
      testedAt: new Date().toISOString(),
    };
  }

  let parsedUrl: URL | null = null;
  try {
    parsedUrl = new URL(url);
  } catch {
    checks.push({
      code: "mastra_gateway_url_invalid",
      level: "error",
      message: `Invalid URL: ${url}`,
    });
  }

  if (parsedUrl && parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    checks.push({
      code: "mastra_gateway_url_protocol_invalid",
      level: "error",
      message: `Unsupported URL protocol: ${parsedUrl.protocol}`,
      hint: "Use http:// or https://.",
    });
  }

  if (parsedUrl) {
    checks.push({
      code: "mastra_gateway_url_valid",
      level: "info",
      message: `Configured Mastra server URL: ${parsedUrl.toString()}`,
    });
  }

  // Check agent ID
  if (!mastraAgentId) {
    checks.push({
      code: "mastra_gateway_agent_id_missing",
      level: "error",
      message: "Mastra gateway adapter requires an agent ID.",
      hint: "Set adapterConfig.mastraAgentId to the agent registered in your Mastra instance.",
    });
    return {
      adapterType: ctx.adapterType,
      status: summarizeStatus(checks),
      checks,
      testedAt: new Date().toISOString(),
    };
  }

  checks.push({
    code: "mastra_gateway_agent_id_present",
    level: "info",
    message: `Configured Mastra agent ID: ${mastraAgentId}`,
  });

  // Check API key
  if (apiKey) {
    checks.push({
      code: "mastra_gateway_api_key_present",
      level: "info",
      message: "API key is configured.",
    });
  } else {
    checks.push({
      code: "mastra_gateway_api_key_absent",
      level: "info",
      message: "No API key configured (OK for unauthenticated Mastra servers).",
    });
  }

  // Probe: try to reach the agent
  if (parsedUrl) {
    try {
      const clientHeaders: Record<string, string> = {};
      if (apiKey) {
        clientHeaders.Authorization = `Bearer ${apiKey}`;
      }

      const client = new MastraClient({
        baseUrl: url,
        headers: clientHeaders,
      });

      const agent = client.getAgent(mastraAgentId);
      await agent.get();

      checks.push({
        code: "mastra_gateway_probe_ok",
        level: "info",
        message: `Agent "${mastraAgentId}" is reachable on the Mastra server.`,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      checks.push({
        code: "mastra_gateway_probe_failed",
        level: "warn",
        message: `Could not reach agent "${mastraAgentId}": ${message}`,
        hint: "Verify the Mastra server is running and the agent ID is correct.",
      });
    }
  }

  return {
    adapterType: ctx.adapterType,
    status: summarizeStatus(checks),
    checks,
    testedAt: new Date().toISOString(),
  };
}
