import type { InfiniteData } from "@tanstack/react-query";
import type { ArtifactContext, ArtifactRef } from "@/api/artifacts/models";
import type { JobStep, StepPages } from "@/api/jobs/models";
import type { MemoryChange } from "@/api/memory/models";
import type { BrowserRequest } from "@/lib/browser/models";

export interface ChatModel {
  id: string;
  name: string;
  note: string;
  /** The one to use until the user picks another; the list is ordered by strength, not by this. */
  isDefault: boolean;
  /** Empty for the normal models; "claude" for a Claude agent that answers through Herdr. Older servers send none. */
  provider?: string;
}

export interface ChatSummary {
  id: string;
  title: string;
  updatedAt: string;
}

/** A page of the chats, newest first; `nextCursor` asks for the one after, and is null on the last. */
export interface ChatSummaryPage {
  items: ChatSummary[];
  nextCursor: string | null;
}

/** The loaded pages of one chat list, each with the cursor it was asked with. */
export type ChatPages = InfiniteData<ChatSummaryPage, string | null>;

/**
 * "running": the server is still writing the reply (seen when a chat is opened mid-reply).
 * "streaming": the same, for a reply this tab is receiving.
 */
type MessageStatus = "completed" | "stopped" | "failed" | "running" | "streaming";

export interface ToolCall {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  /** "running" until the result arrives. Shown while the reply is written; the server does not save it. */
  status: "running" | "done" | "failed";
  /** The short line the result came with. */
  result?: string;
  /** For a tool that works in steps (translate_pdf): the same steps the Translate PDF screen shows. */
  steps?: JobStep[];
  pages?: StepPages;
  /** For a browser tool: the page it works on, once the extension said which. Shown live only. */
  page?: { title: string; url: string };
}

/** What the assistant asked the user to pick from (the ask_user tool). */
interface ChatQuestion {
  question: string;
  options: string[];
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  attachments: Attachment[];
  status: MessageStatus;
  createdAt: string;
  /** When a reply ended (completed or failed); not set for user messages, running, older and imported ones. */
  completedAt?: string | null;
  toolCalls?: ToolCall[];
  /** Documents this reply made or changed. */
  artifacts?: ArtifactRef[];
  /** What the model reasoned while writing this reply. Shown live; the server does not save it. */
  thinking?: string;
  /** The text was replaced after its review. Shown live; the server does not save it. */
  revised?: boolean;
  /** Set when the reply ended by asking the user to choose; the choice is the next message. */
  question?: ChatQuestion | null;
  /** What this reply changed, or wants to change, in the account memory. Shown live; not saved. */
  memory?: MemoryChange[];
  /** The changes of this reply that still wait for the user; kept by the server. */
  memorySuggestions?: MemoryChange[] | null;
  /**
   * Tokens of all model calls behind this reply (the input counts the system prompt, the history and the tool
   * rounds). Only replies that were counted have them.
   */
  inputTokens?: number | null;
  outputTokens?: number | null;
}

export interface Chat {
  id: string;
  title: string;
  /** The newest page and the older ones loaded since, oldest first. */
  messages: ChatMessage[];
  /** There are messages older than the first one here. */
  hasMoreMessages?: boolean;
}

export interface MessagePage {
  items: ChatMessage[];
  hasMore: boolean;
}

export interface Attachment {
  id: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  kind: "image" | "file";
}

export interface SendMessageRequest {
  content: string;
  modelId: string;
  attachmentIds?: string[];
  editMessageId?: string;
  /** The document open beside the chat: the message is about it. */
  artifactContext?: ArtifactContext;
  /** The Duck extension answered a ping, and the user has not turned the browser off for this chat. */
  browserConnected?: boolean;
}

/** What the reply stream can say. */
export type ChatEvent =
  | { type: "message_started"; userMessage?: ChatMessage; assistantMessageId: string }
  | { type: "delta"; text: string }
  /** The whole new text of the reply, in place of what has come so far. */
  | { type: "revised"; text: string }
  | { type: "tool_call"; tool: string; args: Record<string, unknown> }
  | { type: "tool_result"; tool: string; ok: boolean; result: string }
  | {
      type: "tool_step";
      tool: string;
      kind: "steps_planned" | "step_started" | "step_progress" | "step_completed" | "step_failed";
      steps?: { id: string; label: string }[] | null;
      step_id?: string | null;
      progress?: { total: number; completed: number; failed: number; pending: number } | null;
      outcome?: string | null;
    }
  | { type: "thinking"; text: string }
  /** The assistant asks for something in the user's browser; the page does it and posts the result. */
  | ({ type: "browser_request" } & BrowserRequest)
  | { type: "artifact"; artifact: ArtifactRef }
  | { type: "question"; question: string; options: string[] }
  | ({ type: "memory" } & MemoryChange)
  | { type: "completed"; assistantMessage: ChatMessage }
  | { type: "title"; title: string }
  | { type: "error"; message: string };

/** A chat brought over from another product's export. */
export interface ImportConversation {
  /** Its id over there: sending it again is answered with "skipped". */
  externalId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: {
    role: "user" | "assistant";
    content: string;
    createdAt: string;
    /** Files uploaded beforehand that belong to this message; at most 5. */
    attachmentIds?: string[];
  }[];
}

export interface ImportResult {
  externalId: string;
  status: "imported" | "skipped" | "failed";
  conversationId?: string | null;
  reason?: string | null;
}
