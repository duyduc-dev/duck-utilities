import { attachmentUrl } from "@/utilities/attachments";
import { normalizeMessage } from "@/utilities/chat";
import { apiDownload, apiFetch, apiStream } from "@/lib/http";
import type { SseEvent } from "@/lib/http/service";
import type { BrowserResult } from "@/lib/browser/models";
import type {
  Attachment,
  Chat,
  ChatEvent,
  ChatModel,
  ChatSummary,
  ChatSummaryPage,
  ImportConversation,
  ImportResult,
  MessagePage,
  SendMessageRequest,
} from "./models";

const PAGE_SIZE = 30;

const chatPath = (id: string) => `/v1/conversations/${encodeURIComponent(id)}`;

export const listModels = () => apiFetch<ChatModel[]>("/v1/models");

export const listChatPage = (query: string, cursor: string | null) =>
  apiFetch<ChatSummaryPage>("/v1/conversations/page", {
    params: { limit: PAGE_SIZE, cursor: cursor ?? undefined, query: query || undefined },
  });

export const createChat = () => apiFetch<ChatSummary>("/v1/conversations", { method: "POST" });

/** The chat with its newest messages only: polling it stays small however long the chat is. */
export const getChat = async (id: string): Promise<Chat> => {
  const chat = await apiFetch<Chat>(chatPath(id), { params: { limit: PAGE_SIZE } });
  return { ...chat, messages: (chat.messages ?? []).map(normalizeMessage) };
};

export const listOlderMessages = async (id: string, before: string): Promise<MessagePage> => {
  const page = await apiFetch<MessagePage>(`${chatPath(id)}/messages`, {
    params: { before, limit: PAGE_SIZE },
  });
  return { ...page, items: page.items.map(normalizeMessage) };
};

export const renameChat = ({ id, title }: { id: string; title: string }) =>
  apiFetch<ChatSummary>(chatPath(id), { method: "PATCH", data: { title } });

export const deleteChat = (id: string) => apiFetch<void>(chatPath(id), { method: "DELETE" });

export const uploadAttachment = ({
  file,
  signal,
  onProgress,
}: {
  file: File;
  signal?: AbortSignal;
  /** Fraction sent, 0 to 1. */
  onProgress?: (fraction: number) => void;
}) => {
  const body = new FormData();
  body.set("file", file);
  return apiFetch<Attachment>("/v1/conversation-attachments", {
    method: "POST",
    data: body,
    signal,
    onUploadProgress: (event) => onProgress?.(event.total ? event.loaded / event.total : 0),
  });
};

export const deleteAttachment = (id: string) =>
  apiFetch<void>(attachmentUrl(id), { method: "DELETE" });

export const downloadAttachment = (id: string) => apiDownload(attachmentUrl(id));

export const importChats = (conversations: ImportConversation[]) =>
  apiFetch<{ results: ImportResult[] }>("/v1/conversations/import", {
    method: "POST",
    data: { source: "claude", conversations },
  });

export const stopChat = (id: string) => apiFetch<void>(`${chatPath(id)}/stop`, { method: "POST" });

/** What the extension answered to a `browser_request` of a reply; 404 means the run is over. */
export const postBrowserResult = (chatId: string, messageId: string, result: BrowserResult) =>
  apiFetch<void>(`${chatPath(chatId)}/messages/${encodeURIComponent(messageId)}/browser-result`, {
    method: "POST",
    data: {
      id: result.id,
      ok: result.ok,
      error: result.error,
      tab: result.tab,
      image: result.image,
      text: result.text,
      elements: result.elements,
      tabs: result.tabs,
      groupId: result.groupId,
      groupTitle: result.groupTitle,
      tabIds: result.tabIds,
      skipped: result.skipped,
    },
  });

/** Whether an event carries what its type promises: a broken one must not add "undefined" to the answer. */
function isComplete(event: ChatEvent) {
  if (event.type === "delta" || event.type === "revised" || event.type === "thinking") {
    return typeof event.text === "string";
  }
  if (event.type === "message_started") return typeof event.assistantMessageId === "string";
  if (event.type === "completed") return !!event.assistantMessage;
  if (event.type === "memory") return typeof event.action === "string";
  if (event.type === "browser_request") {
    return typeof event.id === "string" && typeof event.action === "string";
  }
  return true;
}

async function* events(source: AsyncGenerator<SseEvent>): AsyncGenerator<ChatEvent> {
  for await (const { event, data } of source) {
    if (typeof data !== "object" || data === null) continue;
    const parsed = { ...data, type: event } as ChatEvent;
    if (!isComplete(parsed)) continue;
    if (parsed.type === "message_started" && parsed.userMessage) {
      parsed.userMessage = normalizeMessage(parsed.userMessage);
    } else if (parsed.type === "completed") {
      parsed.assistantMessage = normalizeMessage(parsed.assistantMessage);
    }
    yield parsed;
  }
}

export const streamMessage = (chatId: string, body: SendMessageRequest, signal: AbortSignal) =>
  events(apiStream(`${chatPath(chatId)}/messages`, { body, signal }));

export const streamRegenerate = (
  chatId: string,
  assistantMessageId: string,
  options: { modelId?: string; browserConnected?: boolean },
  signal: AbortSignal,
) =>
  events(
    apiStream(`${chatPath(chatId)}/messages/${encodeURIComponent(assistantMessageId)}/regenerate`, {
      body: options.modelId || options.browserConnected ? options : undefined,
      signal,
    }),
  );
