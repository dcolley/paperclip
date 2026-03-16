import type { TranscriptEntry } from "@paperclipai/adapter-utils";

function safeJsonParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return null;
  return value as Record<string, unknown>;
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/**
 * Parse a single stdout line emitted by the Mastra Gateway adapter's `execute()`.
 *
 * Expected JSON shapes on stdout:
 *
 * Init:
 *   { "type": "init", "model": "...", "agentId": "...", "threadId": "..." }
 *
 * Text delta (streaming):
 *   { "type": "text-delta", "text": "..." }
 *
 * Tool call:
 *   { "type": "tool-call", "toolName": "...", "toolCallId": "...", "args": {...} }
 *
 * Tool result:
 *   { "type": "tool-result", "toolCallId": "...", "result": "...", "isError": false }
 *
 * Step finish:
 *   { "type": "step-finish", "stepIndex": 0 }
 *
 * Finish / result:
 *   { "type": "finish", "text": "...", "usage": { "inputTokens": N, "outputTokens": N }, "costUsd": N }
 *
 * System messages:
 *   { "type": "system", "message": "..." }
 *
 * Paperclip heartbeat callback:
 *   { "type": "paperclip-callback", "action": "checkout|update|comment|...", "detail": "..." }
 */
export function parseMastraGatewayStdoutLine(
  line: string,
  ts: string,
): TranscriptEntry[] {
  const trimmed = line.trim();
  if (!trimmed) return [];

  const parsed = asRecord(safeJsonParse(trimmed));
  if (!parsed) {
    return [{ kind: "stdout", ts, text: line }];
  }

  const type = asString(parsed.type);

  // --- init ---
  if (type === "init") {
    return [
      {
        kind: "init",
        ts,
        model: asString(parsed.model) || "mastra-gateway",
        sessionId: asString(parsed.threadId) || asString(parsed.agentId) || "",
      },
    ];
  }

  // --- text-delta (streaming text from agent) ---
  if (type === "text-delta") {
    const text = asString(parsed.text);
    if (!text) return [];
    return [{ kind: "assistant", ts, text, delta: true }];
  }

  // --- tool-call ---
  if (type === "tool-call") {
    return [
      {
        kind: "tool_call",
        ts,
        name: asString(parsed.toolName) || "unknown",
        toolUseId: asString(parsed.toolCallId) || undefined,
        input: parsed.args ?? {},
      },
    ];
  }

  // --- tool-result ---
  if (type === "tool-result") {
    const content =
      typeof parsed.result === "string"
        ? parsed.result
        : JSON.stringify(parsed.result ?? "");
    return [
      {
        kind: "tool_result",
        ts,
        toolUseId: asString(parsed.toolCallId),
        content,
        isError: parsed.isError === true,
      },
    ];
  }

  // --- step-finish (informational, map to system) ---
  if (type === "step-finish") {
    return [
      {
        kind: "system",
        ts,
        text: `Step ${asNumber(parsed.stepIndex) + 1} completed`,
      },
    ];
  }

  // --- finish (final result with usage) ---
  if (type === "finish") {
    const usage = asRecord(parsed.usage) ?? {};
    return [
      {
        kind: "result",
        ts,
        text: asString(parsed.text),
        inputTokens: asNumber(usage.inputTokens),
        outputTokens: asNumber(usage.outputTokens),
        cachedTokens: asNumber(usage.cachedInputTokens),
        costUsd: asNumber(parsed.costUsd),
        subtype: "",
        isError: false,
        errors: [],
      },
    ];
  }

  // --- system messages ---
  if (type === "system") {
    const message = asString(parsed.message);
    return message ? [{ kind: "system", ts, text: message }] : [];
  }

  // --- paperclip-callback (agent calling back to Paperclip API) ---
  if (type === "paperclip-callback") {
    const action = asString(parsed.action);
    const detail = asString(parsed.detail);
    return [
      {
        kind: "system",
        ts,
        text: `[paperclip] ${action}${detail ? `: ${detail}` : ""}`,
      },
    ];
  }

  // --- thinking / reasoning ---
  if (type === "thinking" || type === "reasoning") {
    const text = asString(parsed.text);
    if (text) return [{ kind: "thinking", ts, text }];
  }

  // --- error ---
  if (type === "error") {
    const message = asString(parsed.error) || asString(parsed.message);
    return message ? [{ kind: "stderr", ts, text: message }] : [];
  }

  // Unrecognised JSON — pass through as stdout
  return [{ kind: "stdout", ts, text: line }];
}
