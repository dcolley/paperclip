import { fileURLToPath } from "node:url";
import path from "node:path";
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
  readPaperclipSkillMarkdown,
  joinPromptSections,
  redactEnvForLogs,
} from "@paperclipai/adapter-utils/server-utils";
import { MastraClient } from "@mastra/client-js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

type ThreadStrategy = "per_agent" | "per_issue" | "per_run";

type WakePayload = {
  runId: string;
  agentId: string;
  companyId: string;
  taskId: string | null;
  issueId: string | null;
  wakeReason: string | null;
  wakeCommentId: string | null;
  approvalId: string | null;
  approvalStatus: string | null;
  issueIds: string[];
};

function nonEmpty(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : null;
}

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

function buildWakePayload(ctx: AdapterExecutionContext): WakePayload {
  const { runId, agent, context } = ctx;
  return {
    runId,
    agentId: agent.id,
    companyId: agent.companyId,
    taskId: nonEmpty(context.taskId) ?? nonEmpty(context.issueId),
    issueId: nonEmpty(context.issueId),
    wakeReason: nonEmpty(context.wakeReason),
    wakeCommentId:
      nonEmpty(context.wakeCommentId) ?? nonEmpty(context.commentId),
    approvalId: nonEmpty(context.approvalId),
    approvalStatus: nonEmpty(context.approvalStatus),
    issueIds: Array.isArray(context.issueIds)
      ? context.issueIds.filter(
          (value): value is string =>
            typeof value === "string" && value.trim().length > 0,
        )
      : [],
  };
}

function resolvePaperclipApiUrlOverride(value: unknown): string | null {
  const raw = nonEmpty(value);
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:")
      return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function buildPaperclipEnvForWake(
  ctx: AdapterExecutionContext,
  wakePayload: WakePayload,
): Record<string, string> {
  const paperclipApiUrlOverride = resolvePaperclipApiUrlOverride(
    ctx.config.paperclipApiUrl,
  );
  const paperclipEnv: Record<string, string> = {
    ...buildPaperclipEnv(ctx.agent),
    PAPERCLIP_RUN_ID: ctx.runId,
  };

  if (paperclipApiUrlOverride) {
    paperclipEnv.PAPERCLIP_API_URL = paperclipApiUrlOverride;
  }
  if (wakePayload.taskId)
    paperclipEnv.PAPERCLIP_TASK_ID = wakePayload.taskId;
  if (wakePayload.wakeReason)
    paperclipEnv.PAPERCLIP_WAKE_REASON = wakePayload.wakeReason;
  if (wakePayload.wakeCommentId)
    paperclipEnv.PAPERCLIP_WAKE_COMMENT_ID = wakePayload.wakeCommentId;
  if (wakePayload.approvalId)
    paperclipEnv.PAPERCLIP_APPROVAL_ID = wakePayload.approvalId;
  if (wakePayload.approvalStatus)
    paperclipEnv.PAPERCLIP_APPROVAL_STATUS = wakePayload.approvalStatus;
  if (wakePayload.issueIds.length > 0) {
    paperclipEnv.PAPERCLIP_LINKED_ISSUE_IDS = wakePayload.issueIds.join(",");
  }

  return paperclipEnv;
}

function buildWakeText(
  payload: WakePayload,
  paperclipEnv: Record<string, string>,
): string {
  const orderedKeys = [
    "PAPERCLIP_RUN_ID",
    "PAPERCLIP_AGENT_ID",
    "PAPERCLIP_COMPANY_ID",
    "PAPERCLIP_API_URL",
    "PAPERCLIP_TASK_ID",
    "PAPERCLIP_WAKE_REASON",
    "PAPERCLIP_WAKE_COMMENT_ID",
    "PAPERCLIP_APPROVAL_ID",
    "PAPERCLIP_APPROVAL_STATUS",
    "PAPERCLIP_LINKED_ISSUE_IDS",
  ];

  const envLines: string[] = [];
  for (const key of orderedKeys) {
    const value = paperclipEnv[key];
    if (!value) continue;
    envLines.push(`${key}=${value}`);
  }

  const issueIdHint = payload.taskId ?? payload.issueId ?? "";
  const apiBaseHint =
    paperclipEnv.PAPERCLIP_API_URL ?? "<set PAPERCLIP_API_URL>";

  const lines = [
    "Paperclip wake event for a Mastra gateway adapter.",
    "",
    "Run this procedure now. Do not guess undocumented endpoints and do not ask for additional heartbeat docs.",
    "",
    "Set these values in your run context:",
    ...envLines,
    "PAPERCLIP_API_KEY=<use your configured Paperclip API key>",
    "",
    `api_base=${apiBaseHint}`,
    `task_id=${payload.taskId ?? ""}`,
    `issue_id=${payload.issueId ?? ""}`,
    `wake_reason=${payload.wakeReason ?? ""}`,
    `wake_comment_id=${payload.wakeCommentId ?? ""}`,
    `approval_id=${payload.approvalId ?? ""}`,
    `approval_status=${payload.approvalStatus ?? ""}`,
    `linked_issue_ids=${payload.issueIds.join(",")}`,
    "",
    "HTTP rules:",
    "- Use Authorization: Bearer $PAPERCLIP_API_KEY on every API call.",
    "- Use X-Paperclip-Run-Id: $PAPERCLIP_RUN_ID on every mutating API call.",
    "- Use only /api endpoints listed below.",
    "- Do NOT call guessed endpoints like /api/cloud-adapter/*, /api/cloud-adapters/*, /api/adapters/cloud/*, or /api/heartbeat.",
    "",
    "Workflow:",
    "1) GET /api/agents/me",
    `2) Determine issueId: PAPERCLIP_TASK_ID if present, otherwise issue_id (${issueIdHint}).`,
    "3) If issueId exists:",
    '   - POST /api/issues/{issueId}/checkout with {"agentId":"$PAPERCLIP_AGENT_ID","expectedStatuses":["todo","backlog","blocked"]}',
    "   - GET /api/issues/{issueId}",
    "   - GET /api/issues/{issueId}/comments",
    "   - Execute the issue instructions exactly.",
    '   - If instructions require a comment, POST /api/issues/{issueId}/comments with {"body":"..."}.',
    '   - PATCH /api/issues/{issueId} with {"status":"done","comment":"what changed and why"}.',
    "4) If issueId does not exist:",
    "   - GET /api/companies/$PAPERCLIP_COMPANY_ID/issues?assigneeAgentId=$PAPERCLIP_AGENT_ID&status=todo,in_progress,blocked",
    "   - Pick in_progress first, then todo, then blocked, then execute step 3.",
    "",
    "Useful endpoints for issue work:",
    "- POST /api/issues/{issueId}/comments",
    "- PATCH /api/issues/{issueId}",
    "- POST /api/companies/{companyId}/issues (when asked to create a new issue)",
    "",
    "Complete the workflow in this run.",
  ];
  return lines.join("\n");
}

async function buildFullPrompt(
  ctx: AdapterExecutionContext,
  config: Record<string, unknown>,
  wakePayload: WakePayload,
  paperclipEnv: Record<string, string>,
): Promise<string> {
  const promptTemplate = asString(config.promptTemplate, "");
  const injectHeartbeatProcedure = asBoolean(
    config.injectHeartbeatProcedure,
    true,
  );
  const injectPaperclipSkill = asBoolean(config.injectPaperclipSkill, true);

  const sections: string[] = [];

  // 1. Inject the Paperclip SKILL.md if enabled
  if (injectPaperclipSkill) {
    const skillMarkdown = await readPaperclipSkillMarkdown(__dirname, "paperclip");
    if (skillMarkdown) {
      sections.push(skillMarkdown);
    }
  }

  // 2. Inject the wake text with env vars and heartbeat workflow
  if (injectHeartbeatProcedure) {
    sections.push(buildWakeText(wakePayload, paperclipEnv));
  }

  // 3. Add user's prompt template or fallback prompt
  if (promptTemplate) {
    const rendered = renderTemplate(promptTemplate, {
      agent: ctx.agent,
      context: ctx.context,
      runtime: ctx.runtime,
    });
    sections.push(rendered);
  } else {
    const fallback =
      (ctx.config as Record<string, unknown>)?.prompt as string | undefined;
    if (fallback) {
      sections.push(fallback);
    }
  }

  return joinPromptSections(sections, "\n\n---\n\n");
}

export async function execute(
  ctx: AdapterExecutionContext,
): Promise<AdapterExecutionResult> {
  const config = parseObject(ctx.agent.adapterConfig);
  const url = asString(config.url, "").trim();
  const mastraAgentId = asString(config.mastraAgentId, "").trim();
  const apiKey = asString(config.apiKey, "").trim();
  const model = asString(config.model, "");
  const useStreaming = asBoolean(config.useStreaming, true);
  const threadStrategy = asString(
    config.threadStrategy,
    "per_agent",
  ) as ThreadStrategy;

  if (!url) {
    return {
      exitCode: 1,
      errorMessage:
        "Mastra gateway adapter requires a server URL (adapterConfig.url).",
    };
  }

  if (!mastraAgentId) {
    return {
      exitCode: 1,
      errorMessage:
        "Mastra gateway adapter requires an agent ID (adapterConfig.mastraAgentId).",
    };
  }

  // Build wake payload and enriched Paperclip env
  const wakePayload = buildWakePayload(ctx);
  const paperclipEnv = buildPaperclipEnvForWake(ctx, wakePayload);

  // Resolve thread ID based on strategy
  const threadId = resolveThreadId(
    threadStrategy,
    ctx.agent.id,
    wakePayload.taskId,
    ctx.runId,
  );

  // Build full prompt with heartbeat procedure + skill injection
  const prompt = await buildFullPrompt(ctx, config, wakePayload, paperclipEnv);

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

  // Emit redacted Paperclip env info
  const redactedEnv = redactEnvForLogs(paperclipEnv);
  emit(ctx, {
    type: "system",
    message: `Paperclip env: ${Object.entries(redactedEnv).map(([k, v]) => `${k}=${v}`).join(", ")}`,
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

                  if (
                    eventType === "text-delta" ||
                    eventType === "textDelta"
                  ) {
                    const text =
                      parsed.text ??
                      parsed.delta?.text ??
                      parsed.payload?.text ??
                      "";
                    if (text) {
                      fullText += text;
                      emit(ctx, { type: "text-delta", text });
                    }
                  } else if (
                    eventType === "tool-call" ||
                    eventType === "toolCall"
                  ) {
                    emit(ctx, {
                      type: "tool-call",
                      toolName:
                        parsed.toolName ?? parsed.name ?? "unknown",
                      toolCallId: parsed.toolCallId ?? parsed.id ?? "",
                      args: parsed.args ?? parsed.input ?? {},
                    });
                  } else if (
                    eventType === "tool-result" ||
                    eventType === "toolResult"
                  ) {
                    emit(ctx, {
                      type: "tool-result",
                      toolCallId: parsed.toolCallId ?? parsed.id ?? "",
                      result: parsed.result ?? parsed.output ?? "",
                      isError: parsed.isError ?? false,
                    });
                  } else if (
                    eventType === "step-finish" ||
                    eventType === "stepFinish"
                  ) {
                    emit(ctx, { type: "step-finish", stepIndex });
                    stepIndex++;
                  } else if (
                    eventType === "finish" ||
                    eventType === "done"
                  ) {
                    const usage = parsed.usage ?? {};
                    inputTokens =
                      usage.inputTokens ?? usage.promptTokens ?? 0;
                    outputTokens =
                      usage.outputTokens ?? usage.completionTokens ?? 0;
                    if (parsed.text) fullText = parsed.text;
                    emit(ctx, {
                      type: "finish",
                      text: fullText,
                      usage: { inputTokens, outputTokens },
                    });
                  } else if (eventType === "error") {
                    emit(ctx, {
                      type: "error",
                      error:
                        parsed.error ??
                        parsed.message ??
                        "Unknown stream error",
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
