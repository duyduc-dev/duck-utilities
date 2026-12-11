export interface ChatModel {
  id: string;
  name: string;
  note: string;
}

export interface ChatSummary {
  id: string;
  title: string;
  updatedAt: string;
}

/**
 * "running": the server is still writing the reply (seen when a chat is opened mid-reply).
 * "streaming": the same, for a reply this tab is receiving.
 */
export type MessageStatus = "completed" | "stopped" | "failed" | "running" | "streaming";

export interface ToolCall {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  /** "running" until the result arrives. Shown while the reply is written; the server does not save it. */
  status: "running" | "done" | "failed";
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  attachments: Attachment[];
  status: MessageStatus;
  createdAt: string;
  toolCalls?: ToolCall[];
}

export interface Chat {
  id: string;
  title: string;
  messages: ChatMessage[];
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
}

/** What the reply stream can say. */
export type ChatEvent =
  | { type: "message_started"; userMessage?: ChatMessage; assistantMessageId: string }
  | { type: "delta"; text: string }
  | { type: "tool_call"; tool: string; args: Record<string, unknown> }
  | { type: "tool_result"; tool: string; ok: boolean; result: string }
  | { type: "completed"; assistantMessage: ChatMessage }
  | { type: "title"; title: string }
  | { type: "error"; message: string };
