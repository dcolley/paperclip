/**
 * Paperclip connection context.
 *
 * Resolved from either the Mastra RuntimeContext (when the adapter passes
 * values through request headers / tool config) or from process.env as a
 * fallback (when the Mastra server is launched with PAPERCLIP_* vars set).
 */

export interface PaperclipContext {
  /** Paperclip API base URL (no trailing slash). */
  apiUrl: string;
  /** Bearer token for Paperclip API auth. */
  apiKey: string;
  /** This agent's Paperclip agent ID. */
  agentId: string;
  /** The company this agent belongs to. */
  companyId: string;
  /** Current heartbeat run ID (for X-Paperclip-Run-Id header). */
  runId: string;
  /** Task/issue ID that triggered this wake (optional). */
  taskId?: string;
  /** Reason this heartbeat was triggered (optional). */
  wakeReason?: string;
  /** Specific comment that triggered this wake (optional). */
  wakeCommentId?: string;
  /** Approval ID if wake was approval-triggered (optional). */
  approvalId?: string;
  /** Linked issue IDs, comma-separated (optional). */
  linkedIssueIds?: string;
}

/**
 * Resolve Paperclip context from available sources.
 *
 * Priority: explicit config > runtimeContext > process.env
 */
export function resolvePaperclipContext(
  runtimeCtx?: Record<string, unknown>,
): PaperclipContext {
  const get = (key: string): string => {
    // 1. Check runtimeContext (injected by adapter via request)
    if (runtimeCtx && typeof runtimeCtx[key] === "string") {
      return runtimeCtx[key] as string;
    }
    // 2. Check camelCase variant in runtimeContext
    const camel = key
      .toLowerCase()
      .replace(/_([a-z])/g, (_, c) => c.toUpperCase());
    if (runtimeCtx && typeof runtimeCtx[camel] === "string") {
      return runtimeCtx[camel] as string;
    }
    // 3. Fall back to process.env
    return process.env[key] ?? "";
  };

  const apiUrl = get("PAPERCLIP_API_URL").replace(/\/+$/, "");
  const apiKey = get("PAPERCLIP_API_KEY");
  const agentId = get("PAPERCLIP_AGENT_ID");
  const companyId = get("PAPERCLIP_COMPANY_ID");
  const runId = get("PAPERCLIP_RUN_ID");

  if (!apiUrl) {
    throw new Error(
      "PAPERCLIP_API_URL is not set. Cannot call Paperclip API. " +
        "Ensure the Mastra adapter or environment provides PAPERCLIP_* variables.",
    );
  }
  if (!apiKey) {
    throw new Error(
      "PAPERCLIP_API_KEY is not set. Cannot authenticate with Paperclip API.",
    );
  }

  return {
    apiUrl,
    apiKey,
    agentId,
    companyId,
    runId,
    taskId: get("PAPERCLIP_TASK_ID") || undefined,
    wakeReason: get("PAPERCLIP_WAKE_REASON") || undefined,
    wakeCommentId: get("PAPERCLIP_WAKE_COMMENT_ID") || undefined,
    approvalId: get("PAPERCLIP_APPROVAL_ID") || undefined,
    linkedIssueIds: get("PAPERCLIP_LINKED_ISSUE_IDS") || undefined,
  };
}
