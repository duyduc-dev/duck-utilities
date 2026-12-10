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

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  attachments: Attachment[];
  status: MessageStatus;
  createdAt: string;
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
  | { type: "completed"; assistantMessage: ChatMessage }
  | { type: "title"; title: string }
  | { type: "error"; message: string };
