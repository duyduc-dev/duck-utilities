import { attachmentUrl } from "@/utilities/attachments";
import { normalizeMessage } from "@/utilities/chat";
import { apiDownload, apiFetch, apiStream } from "@/lib/http";
import type {
  Attachment,
  Chat,
  ChatEvent,
  ChatModel,
  ChatSummary,
  SendMessageRequest,
} from "./models";

const chatPath = (id: string) => `/v1/conversations/${encodeURIComponent(id)}`;

export const listModels = () => apiFetch<ChatModel[]>("/v1/models");

export const listChats = (query: string) =>
  apiFetch<ChatSummary[]>("/v1/conversations", { params: query ? { query } : undefined });

export const createChat = () => apiFetch<ChatSummary>("/v1/conversations", { method: "POST" });

export const getChat = async (id: string): Promise<Chat> => {
  const chat = await apiFetch<Chat>(chatPath(id));
  return { ...chat, messages: (chat.messages ?? []).map(normalizeMessage) };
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

export const stopChat = (id: string) => apiFetch<void>(`${chatPath(id)}/stop`, { method: "POST" });

async function* events(source: ReturnType<typeof apiStream>): AsyncGenerator<ChatEvent> {
  for await (const { event, data } of source) {
    const parsed = { type: event, ...(data as object) } as ChatEvent;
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
  modelId: string | undefined,
  signal: AbortSignal,
) =>
  events(
    apiStream(`${chatPath(chatId)}/messages/${encodeURIComponent(assistantMessageId)}/regenerate`, {
      body: modelId ? { modelId } : undefined,
      signal,
    }),
  );
