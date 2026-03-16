/**
 * Thin HTTP client for the Paperclip REST API.
 *
 * All methods accept a PaperclipContext and return typed responses.
 * Errors are thrown with the Paperclip status code and message so the
 * Mastra agent can reason about them (e.g. 409 = already checked out).
 */

import type { PaperclipContext } from "./context.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function headers(ctx: PaperclipContext, mutating = false): Record<string, string> {
  const h: Record<string, string> = {
    Authorization: `Bearer ${ctx.apiKey}`,
    "Content-Type": "application/json",
  };
  if (mutating && ctx.runId) {
    h["X-Paperclip-Run-Id"] = ctx.runId;
  }
  return h;
}

async function request<T = unknown>(
  ctx: PaperclipContext,
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const url = `${ctx.apiUrl}${path}`;
  const mutating = method !== "GET";

  const res = await fetch(url, {
    method,
    headers: headers(ctx, mutating),
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  if (!res.ok) {
    let detail = "";
    try {
      const errBody = await res.json();
      detail = (errBody as Record<string, unknown>).message as string ?? JSON.stringify(errBody);
    } catch {
      detail = await res.text().catch(() => "");
    }
    throw new Error(
      `Paperclip API ${method} ${path} failed: ${res.status} ${res.statusText}${detail ? ` — ${detail}` : ""}`,
    );
  }

  // Some endpoints return 204 No Content
  if (res.status === 204) return undefined as T;

  return (await res.json()) as T;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/** GET /api/agents/me */
export function getMe(ctx: PaperclipContext) {
  return request(ctx, "GET", "/api/agents/me");
}

/** GET /api/agents/me/inbox-lite */
export function getInboxLite(ctx: PaperclipContext) {
  return request(ctx, "GET", "/api/agents/me/inbox-lite");
}

/** POST /api/issues/:issueId/checkout */
export function checkout(
  ctx: PaperclipContext,
  issueId: string,
  expectedStatuses: string[] = ["todo", "backlog", "blocked"],
) {
  return request(ctx, "POST", `/api/issues/${issueId}/checkout`, {
    agentId: ctx.agentId,
    expectedStatuses,
  });
}

/** GET /api/issues/:issueId/heartbeat-context */
export function getHeartbeatCtx(ctx: PaperclipContext, issueId: string) {
  return request(ctx, "GET", `/api/issues/${issueId}/heartbeat-context`);
}

/** GET /api/issues/:issueId/comments */
export function listComments(
  ctx: PaperclipContext,
  issueId: string,
  opts?: { after?: string; order?: "asc" | "desc" },
) {
  const params = new URLSearchParams();
  if (opts?.after) params.set("after", opts.after);
  if (opts?.order) params.set("order", opts.order);
  const qs = params.toString();
  return request(ctx, "GET", `/api/issues/${issueId}/comments${qs ? `?${qs}` : ""}`);
}

/** GET /api/issues/:issueId/comments/:commentId */
export function getCommentById(
  ctx: PaperclipContext,
  issueId: string,
  commentId: string,
) {
  return request(ctx, "GET", `/api/issues/${issueId}/comments/${commentId}`);
}

/** PATCH /api/issues/:issueId */
export function updateIssue(
  ctx: PaperclipContext,
  issueId: string,
  fields: {
    status?: string;
    comment?: string;
    title?: string;
    description?: string;
    priority?: string;
    assigneeAgentId?: string | null;
    assigneeUserId?: string | null;
    projectId?: string;
    goalId?: string;
    parentId?: string;
    billingCode?: string;
  },
) {
  return request(ctx, "PATCH", `/api/issues/${issueId}`, fields);
}

/** POST /api/issues/:issueId/comments */
export function addComment(
  ctx: PaperclipContext,
  issueId: string,
  body: string,
) {
  return request(ctx, "POST", `/api/issues/${issueId}/comments`, { body });
}

/** POST /api/companies/:companyId/issues */
export function createIssue(
  ctx: PaperclipContext,
  fields: {
    title: string;
    description?: string;
    status?: string;
    priority?: string;
    parentId: string;
    goalId?: string;
    assigneeAgentId?: string;
    projectId?: string;
    billingCode?: string;
  },
) {
  return request(
    ctx,
    "POST",
    `/api/companies/${ctx.companyId}/issues`,
    fields,
  );
}

/** POST /api/issues/:issueId/release */
export function releaseIssue(ctx: PaperclipContext, issueId: string) {
  return request(ctx, "POST", `/api/issues/${issueId}/release`);
}
