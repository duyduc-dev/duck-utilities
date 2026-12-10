import { apiFetch, apiStream } from "@/lib/http";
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

export const getChat = (id: string) => apiFetch<Chat>(chatPath(id));

export const renameChat = ({ id, title }: { id: string; title: string }) =>
  apiFetch<ChatSummary>(chatPath(id), { method: "PATCH", data: { title } });

export const deleteChat = (id: string) => apiFetch<void>(chatPath(id), { method: "DELETE" });

export const uploadAttachment = ({ chatId, file }: { chatId: string; file: File }) => {
  const body = new FormData();
  body.set("file", file);
  return apiFetch<Attachment>(`${chatPath(chatId)}/attachments`, { method: "POST", data: body });
};

export const stopChat = (id: string) => apiFetch<void>(`${chatPath(id)}/stop`, { method: "POST" });

async function* events(source: ReturnType<typeof apiStream>): AsyncGenerator<ChatEvent> {
  for await (const { event, data } of source) {
    yield { type: event, ...(data as object) } as ChatEvent;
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
