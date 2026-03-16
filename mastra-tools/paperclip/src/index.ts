/**
 * Paperclip Tools for Mastra Agents
 *
 * These tools let a Mastra agent participate in the Paperclip heartbeat
 * protocol. When Paperclip's mastra adapter wakes an agent, it injects
 * PAPERCLIP_* env vars into the Mastra request context (or as tool config).
 * The agent uses these tools to:
 *
 *   1. Identify itself           → getIdentity
 *   2. Fetch its inbox           → getInbox
 *   3. Checkout a task           → checkoutTask
 *   4. Read task context         → getHeartbeatContext / getComments
 *   5. Update task status        → updateTask
 *   6. Post comments             → postComment
 *   7. Create subtasks           → createSubtask
 *   8. Release a task            → releaseTask
 *
 * All tools read connection params from process.env for PAPERCLIP_API_URL,
 * PAPERCLIP_API_KEY, PAPERCLIP_AGENT_ID, PAPERCLIP_COMPANY_ID, etc.
 *
 * Usage in your Mastra agent:
 *
 *   import { paperclipTools } from '@paperclipai/mastra-tools-paperclip'
 *
 *   const agent = new Agent({
 *     id: 'my-paperclip-agent',
 *     tools: paperclipTools,
 *     ...
 *   })
 */

export {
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
  paperclipTools,
} from "./tools.js";

export { type PaperclipContext, resolvePaperclipContext } from "./context.js";
export { PAPERCLIP_HEARTBEAT_INSTRUCTIONS } from "./system-prompt.js";
