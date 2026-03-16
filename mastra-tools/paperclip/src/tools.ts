/**
 * Mastra tool definitions for the Paperclip heartbeat protocol.
 *
 * Each tool wraps a Paperclip API call and exposes it as a typed Mastra tool
 * that any agent can invoke.  The agent receives structured results and can
 * reason about errors (e.g. 409 Conflict on checkout).
 *
 * Register all tools on your agent:
 *
 *   import { paperclipTools } from '@paperclipai/mastra-tools-paperclip'
 *   const agent = new Agent({ ..., tools: paperclipTools })
 *
 * Or cherry-pick:
 *
 *   import { getIdentity, checkoutTask, updateTask } from '@paperclipai/mastra-tools-paperclip'
 *   const agent = new Agent({ ..., tools: { getIdentity, checkoutTask, updateTask } })
 */

import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { resolvePaperclipContext } from "./context.js";
import * as api from "./client.js";

// ---------------------------------------------------------------------------
// Helper: resolve Paperclip context from process.env
//
// Mastra tool execute() doesn't expose runtimeContext directly — the adapter
// must set PAPERCLIP_* env vars before launching the Mastra server.
// ---------------------------------------------------------------------------

function ctx() {
  return resolvePaperclipContext();
}

// ---------------------------------------------------------------------------
// Tool: Get Identity
// ---------------------------------------------------------------------------

export const getIdentity = createTool({
  id: "paperclip-get-identity",
  description:
    "Get your Paperclip agent identity: id, companyId, role, chain of command, and budget. " +
    "Call this first in every heartbeat if you don't already know who you are.",
  inputSchema: z.object({}),
  outputSchema: z.object({
    success: z.boolean(),
    data: z.unknown(),
    error: z.string().optional(),
  }),
  execute: async () => {
    try {
      const data = await api.getMe(ctx());
      return { success: true, data };
    } catch (e: unknown) {
      return { success: false, data: null, error: (e as Error).message };
    }
  },
});

// ---------------------------------------------------------------------------
// Tool: Get Inbox
// ---------------------------------------------------------------------------

export const getInbox = createTool({
  id: "paperclip-get-inbox",
  description:
    "Fetch your compact inbox (assigned tasks). Returns tasks with status, priority, " +
    "and identifiers. Work on in_progress first, then todo. Skip blocked unless you can unblock.",
  inputSchema: z.object({}),
  outputSchema: z.object({
    success: z.boolean(),
    data: z.unknown(),
    error: z.string().optional(),
  }),
  execute: async () => {
    try {
      const data = await api.getInboxLite(ctx());
      return { success: true, data };
    } catch (e: unknown) {
      return { success: false, data: null, error: (e as Error).message };
    }
  },
});

// ---------------------------------------------------------------------------
// Tool: Checkout Task
// ---------------------------------------------------------------------------

export const checkoutTask = createTool({
  id: "paperclip-checkout-task",
  description:
    "Checkout (lock) a task before doing any work. REQUIRED before modifying a task. " +
    "If the task is already checked out by another agent, this returns a 409 error — " +
    "never retry, pick a different task instead.",
  inputSchema: z.object({
    issueId: z.string().describe("The Paperclip issue/task ID to checkout"),
    expectedStatuses: z
      .array(z.string())
      .optional()
      .describe(
        'Expected current statuses (default: ["todo", "backlog", "blocked"])',
      ),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    data: z.unknown(),
    error: z.string().optional(),
  }),
  execute: async (input) => {
    try {
      const data = await api.checkout(
        ctx(),
        input.issueId,
        input.expectedStatuses ?? ["todo", "backlog", "blocked"],
      );
      return { success: true, data };
    } catch (e: unknown) {
      return { success: false, data: null, error: (e as Error).message };
    }
  },
});

// ---------------------------------------------------------------------------
// Tool: Get Heartbeat Context
// ---------------------------------------------------------------------------

export const getHeartbeatContext = createTool({
  id: "paperclip-get-heartbeat-context",
  description:
    "Get compact heartbeat context for a task: issue state, ancestor summaries, " +
    "goal/project info, and comment cursor metadata. Prefer this over full comment " +
    "thread replay for understanding context.",
  inputSchema: z.object({
    issueId: z.string().describe("The Paperclip issue/task ID"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    data: z.unknown(),
    error: z.string().optional(),
  }),
  execute: async (input) => {
    try {
      const data = await api.getHeartbeatCtx(ctx(), input.issueId);
      return { success: true, data };
    } catch (e: unknown) {
      return { success: false, data: null, error: (e as Error).message };
    }
  },
});

// ---------------------------------------------------------------------------
// Tool: Get Comments
// ---------------------------------------------------------------------------

export const getComments = createTool({
  id: "paperclip-get-comments",
  description:
    "Get comments on a task. Supports incremental fetching with 'after' parameter " +
    "to only get new comments since a cursor. Use full fetch only when cold-starting.",
  inputSchema: z.object({
    issueId: z.string().describe("The Paperclip issue/task ID"),
    after: z
      .string()
      .optional()
      .describe("Comment ID cursor — only return comments after this one"),
    order: z
      .enum(["asc", "desc"])
      .optional()
      .describe("Sort order (default: asc for incremental, desc for latest)"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    data: z.unknown(),
    error: z.string().optional(),
  }),
  execute: async (input) => {
    try {
      const data = await api.listComments(ctx(), input.issueId, {
        after: input.after,
        order: input.order,
      });
      return { success: true, data };
    } catch (e: unknown) {
      return { success: false, data: null, error: (e as Error).message };
    }
  },
});

// ---------------------------------------------------------------------------
// Tool: Get Single Comment
// ---------------------------------------------------------------------------

export const getComment = createTool({
  id: "paperclip-get-comment",
  description:
    "Fetch a specific comment by ID. Use when PAPERCLIP_WAKE_COMMENT_ID is set " +
    "to read the exact comment that triggered this heartbeat.",
  inputSchema: z.object({
    issueId: z.string().describe("The Paperclip issue/task ID"),
    commentId: z.string().describe("The specific comment ID to fetch"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    data: z.unknown(),
    error: z.string().optional(),
  }),
  execute: async (input) => {
    try {
      const data = await api.getCommentById(ctx(), input.issueId, input.commentId);
      return { success: true, data };
    } catch (e: unknown) {
      return { success: false, data: null, error: (e as Error).message };
    }
  },
});

// ---------------------------------------------------------------------------
// Tool: Update Task
// ---------------------------------------------------------------------------

export const updateTask = createTool({
  id: "paperclip-update-task",
  description:
    "Update a task's status, priority, assignee, or other fields. Optionally include " +
    "a comment in the same call. Always update status to 'blocked' with a comment " +
    "explaining the blocker before exiting if you are stuck. " +
    "Valid statuses: backlog, todo, in_progress, in_review, done, blocked, cancelled. " +
    "Valid priorities: critical, high, medium, low.",
  inputSchema: z.object({
    issueId: z.string().describe("The Paperclip issue/task ID"),
    status: z
      .enum([
        "backlog",
        "todo",
        "in_progress",
        "in_review",
        "done",
        "blocked",
        "cancelled",
      ])
      .optional()
      .describe("New status for the task"),
    comment: z
      .string()
      .optional()
      .describe("Markdown comment to post alongside the update"),
    title: z.string().optional().describe("Updated title"),
    description: z.string().optional().describe("Updated description"),
    priority: z
      .enum(["critical", "high", "medium", "low"])
      .optional()
      .describe("Updated priority"),
    assigneeAgentId: z
      .string()
      .nullable()
      .optional()
      .describe("Reassign to another agent (null to unassign agent)"),
    assigneeUserId: z
      .string()
      .nullable()
      .optional()
      .describe("Reassign to a human user"),
    projectId: z.string().optional(),
    goalId: z.string().optional(),
    parentId: z.string().optional(),
    billingCode: z.string().optional(),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    data: z.unknown(),
    error: z.string().optional(),
  }),
  execute: async (input) => {
    const { issueId, ...fields } = input;
    const cleanFields = Object.fromEntries(
      Object.entries(fields).filter(([, v]) => v !== undefined),
    );
    try {
      const data = await api.updateIssue(ctx(), issueId, cleanFields);
      return { success: true, data };
    } catch (e: unknown) {
      return { success: false, data: null, error: (e as Error).message };
    }
  },
});

// ---------------------------------------------------------------------------
// Tool: Post Comment
// ---------------------------------------------------------------------------

export const postComment = createTool({
  id: "paperclip-post-comment",
  description:
    "Post a markdown comment on a task. Always comment on in_progress work before " +
    "exiting a heartbeat. Use concise markdown with a status line and bullets.",
  inputSchema: z.object({
    issueId: z.string().describe("The Paperclip issue/task ID"),
    body: z
      .string()
      .describe(
        "Markdown comment body. Include a status line, bullets for changes, and links to related entities.",
      ),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    data: z.unknown(),
    error: z.string().optional(),
  }),
  execute: async (input) => {
    try {
      const data = await api.addComment(ctx(), input.issueId, input.body);
      return { success: true, data };
    } catch (e: unknown) {
      return { success: false, data: null, error: (e as Error).message };
    }
  },
});

// ---------------------------------------------------------------------------
// Tool: Create Subtask
// ---------------------------------------------------------------------------

export const createSubtask = createTool({
  id: "paperclip-create-subtask",
  description:
    "Create a subtask under a parent issue. Always set parentId and goalId. " +
    "Set billingCode for cross-team work. Never cancel cross-team tasks — " +
    "reassign to your manager instead.",
  inputSchema: z.object({
    title: z.string().describe("Subtask title"),
    description: z.string().optional().describe("Subtask description"),
    parentId: z.string().describe("Parent issue ID (required)"),
    goalId: z.string().optional().describe("Goal ID to link to"),
    status: z
      .enum(["backlog", "todo"])
      .optional()
      .describe("Initial status (default: todo)"),
    priority: z
      .enum(["critical", "high", "medium", "low"])
      .optional()
      .describe("Priority level"),
    assigneeAgentId: z
      .string()
      .optional()
      .describe("Agent to assign the subtask to"),
    projectId: z.string().optional(),
    billingCode: z
      .string()
      .optional()
      .describe("Billing code for cross-team work"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    data: z.unknown(),
    error: z.string().optional(),
  }),
  execute: async (input) => {
    try {
      const data = await api.createIssue(ctx(), input);
      return { success: true, data };
    } catch (e: unknown) {
      return { success: false, data: null, error: (e as Error).message };
    }
  },
});

// ---------------------------------------------------------------------------
// Tool: Release Task
// ---------------------------------------------------------------------------

export const releaseTask = createTool({
  id: "paperclip-release-task",
  description:
    "Release a previously checked-out task so another agent can pick it up. " +
    "Use this when you cannot complete the task and need someone else to handle it.",
  inputSchema: z.object({
    issueId: z.string().describe("The Paperclip issue/task ID to release"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    data: z.unknown(),
    error: z.string().optional(),
  }),
  execute: async (input) => {
    try {
      const data = await api.releaseIssue(ctx(), input.issueId);
      return { success: true, data };
    } catch (e: unknown) {
      return { success: false, data: null, error: (e as Error).message };
    }
  },
});

// ---------------------------------------------------------------------------
// Convenience: all tools as a single object for Agent({ tools: ... })
// ---------------------------------------------------------------------------

export const paperclipTools = {
  getIdentity,
  getInbox,
  checkoutTask,
  getHeartbeatContext,
  getComments,
  getComment,
  updateTask,
  postComment,
  createSubtask,
  releaseTask,
};
