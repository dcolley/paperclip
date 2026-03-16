import type {
  AdapterExecutionContext,
  AdapterExecutionResult,
} from "@paperclipai/adapter-utils";
import {
  asString,
  asBoolean,
  parseObject,
  buildPaperclipEnv,
  renderTemplate,
} from "@paperclipai/adapter-utils/server-utils";
import { MastraClient } from "@mastra/client-js";

type ThreadStrategy = "per_agent" | "per_issue" | "per_run";

function resolveThreadId(
  strategy: ThreadStrategy,
  agentId: string,
  taskId: string | null,
  runId: string,
): string {
  switch (strategy) {
    case "per_issue":
      return taskId ? `paperclip-${taskId}` : `paperclip-${runId}`;
    case "per_run":
      return `paperclip-${runId}`;
    case "per_agent":
    default:
      return `paperclip-${agentId}`;
  }
}

function emit(ctx: AdapterExecutionContext, obj: Record<string, unknown>) {
  ctx.onLog("stdout", JSON.stringify(obj) + "\n");
}

export async function execute(
  ctx: AdapterExecutionContext,
): Promise<AdapterExecutionResult> {
  const config = parseObject(ctx.agent.adapterConfig);
  const url = asString(config.url, "").trim();
  const mastraAgentId = asString(config.mastraAgentId, "").trim();
  const apiKey = asString(config.apiKey, "").trim();
  const model = asString(config.model, "");
  const promptTemplate = asString(config.promptTemplate, "");
  const useStreaming = asBoolean(config.useStreaming, true);
  const threadStrategy = asString(config.threadStrategy, "per_agent") as ThreadStrategy;

  if (!url) {
    return {
      exitCode: 1,
      errorMessage: "Mastra adapter requires a server URL (adapterConfig.url).",
    };
  }

  if (!mastraAgentId) {
    return {
      exitCode: 1,
      errorMessage: "Mastra adapter requires an agent ID (adapterConfig.mastraAgentId).",
    };
  }

  // Build Paperclip env vars for the agent
  const paperclipEnv = buildPaperclipEnv(ctx);

  // Resolve thread ID based on strategy
  const taskId =
    (ctx.context as Record<string, unknown>)?.taskId as string | null ?? null;
  const threadId = resolveThreadId(
    threadStrategy,
    ctx.agent.id,
    taskId,
    ctx.runId,
  );

  // Build prompt from template
  const prompt = promptTemplate
    ? renderTemplate(promptTemplate, {
        agent: ctx.agent,
        context: ctx.context,
        runtime: ctx.runtime,
      })
    : (ctx.config as Record<string, unknown>)?.prompt as string ?? "";

  // Build client
  const clientHeaders: Record<string, string> = {};
  if (apiKey) {
    clientHeaders.Authorization = `Bearer ${apiKey}`;
  }

  const client = new MastraClient({
    baseUrl: url,
    headers: clientHeaders,
  });

  const agent = client.getAgent(mastraAgentId);

  // Emit init
  emit(ctx, { type: "init", model, agentId: mastraAgentId, threadId });

  // Emit Paperclip env info
  emit(ctx, {
    type: "system",
    message: `Paperclip env: PAPERCLIP_API_URL=${paperclipEnv.PAPERCLIP_API_URL ?? ""}, PAPERCLIP_AGENT_ID=${paperclipEnv.PAPERCLIP_AGENT_ID ?? ""}`,
  });

  let fullText = "";
  let inputTokens = 0;
  let outputTokens = 0;

  try {
    if (useStreaming) {
      const response = await agent.stream({
        messages: [{ role: "user", content: prompt }],
        threadId,
        runId: ctx.runId,
        ...(Object.keys(paperclipEnv).length > 0
          ? { metadata: { paperclipEnv } }
          : {}),
      });

      if (response.body) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let stepIndex = 0;

        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            const chunk = decoder.decode(value, { stream: true });
            const lines = chunk.split("\n").filter(Boolean);

            for (const line of lines) {
              // SSE format: data: {...}
              if (line.startsWith("data: ")) {
                const data = line.slice(6);
                if (data === "[DONE]") continue;

                try {
                  const parsed = JSON.parse(data);
                  const eventType = parsed.type ?? parsed.event;

                  if (eventType === "text-delta" || eventType === "textDelta") {
                    const text = parsed.text ?? parsed.delta?.text ?? parsed.payload?.text ?? "";
                    if (text) {
                      fullText += text;
                      emit(ctx, { type: "text-delta", text });
                    }
                  } else if (eventType === "tool-call" || eventType === "toolCall") {
                    emit(ctx, {
                      type: "tool-call",
                      toolName: parsed.toolName ?? parsed.name ?? "unknown",
                      toolCallId: parsed.toolCallId ?? parsed.id ?? "",
                      args: parsed.args ?? parsed.input ?? {},
                    });
                  } else if (eventType === "tool-result" || eventType === "toolResult") {
                    emit(ctx, {
                      type: "tool-result",
                      toolCallId: parsed.toolCallId ?? parsed.id ?? "",
                      result: parsed.result ?? parsed.output ?? "",
                      isError: parsed.isError ?? false,
                    });
                  } else if (eventType === "step-finish" || eventType === "stepFinish") {
                    emit(ctx, { type: "step-finish", stepIndex });
                    stepIndex++;
                  } else if (eventType === "finish" || eventType === "done") {
                    const usage = parsed.usage ?? {};
                    inputTokens = usage.inputTokens ?? usage.promptTokens ?? 0;
                    outputTokens = usage.outputTokens ?? usage.completionTokens ?? 0;
                    if (parsed.text) fullText = parsed.text;
                    emit(ctx, {
                      type: "finish",
                      text: fullText,
                      usage: { inputTokens, outputTokens },
                    });
                  } else if (eventType === "error") {
                    emit(ctx, {
                      type: "error",
                      error: parsed.error ?? parsed.message ?? "Unknown stream error",
                    });
                  }
                } catch {
                  // Non-JSON SSE data — ignore
                }
              }
            }
          }
        } finally {
          reader.releaseLock();
        }
      }
    } else {
      // Non-streaming: generate()
      const result = await agent.generate({
        messages: [{ role: "user", content: prompt }],
        threadId,
        runId: ctx.runId,
        ...(Object.keys(paperclipEnv).length > 0
          ? { metadata: { paperclipEnv } }
          : {}),
      });

      fullText = result.text ?? "";
      const usage = result.usage ?? {};
      inputTokens = usage.inputTokens ?? usage.promptTokens ?? 0;
      outputTokens = usage.outputTokens ?? usage.completionTokens ?? 0;

      if (fullText) {
        emit(ctx, { type: "text-delta", text: fullText });
      }
      emit(ctx, {
        type: "finish",
        text: fullText,
        usage: { inputTokens, outputTokens },
      });
    }

    const summary = fullText
      ? fullText.length > 200
        ? fullText.slice(0, 200) + "…"
        : fullText
      : undefined;

    return {
      exitCode: 0,
      usage: { inputTokens, outputTokens, cachedInputTokens: 0 },
      sessionParams: { threadId },
      provider: "mastra",
      model: model || undefined,
      billingType: "api",
      summary,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    emit(ctx, { type: "error", error: message });

    return {
      exitCode: 1,
      errorMessage: message,
      usage: { inputTokens, outputTokens, cachedInputTokens: 0 },
      provider: "mastra",
      model: model || undefined,
      billingType: "api",
    };
  }
}
