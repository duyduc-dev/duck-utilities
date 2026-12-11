import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { stopChat, streamMessage, streamRegenerate } from "@/api/chat";
import type { ArtifactRef } from "@/api/artifacts/models";
import type {
  Attachment,
  Chat,
  ChatEvent,
  ChatMessage,
  SendMessageRequest,
} from "@/api/chat/models";
import { ApiError } from "@/lib/http";
import {
  artifactKey,
  CHAT_ARTIFACTS_KEY,
  LIST_KEY as ARTIFACT_LIST_KEY,
} from "@/queries/artifacts/service";
import { notifyAssistantEdit } from "@/utilities/artifactSessions";
import { chatKey, LIST_KEY } from "@/queries/chat/service";
import {
  applyEvent,
  messagesBefore,
  PENDING_ASSISTANT_ID,
  PENDING_USER_ID,
  pendingMessage,
  settle,
} from "@/utilities/chat";

export interface SendInput extends SendMessageRequest {
  /** Shown at once, before the server confirms the message. */
  attachments?: Attachment[];
}

const STOP_GRACE_MS = 3000;

const isAbort = (error: unknown) => error instanceof DOMException && error.name === "AbortError";

/** Reads the stream to its end; resolves to the failure, or null when it ended or was aborted. */
async function consume(
  source: AsyncGenerator<ChatEvent>,
  onEvent: (event: ChatEvent) => void,
): Promise<unknown> {
  try {
    for await (const event of source) onEvent(event);
    return null;
  } catch (failure) {
    return isAbort(failure) ? null : failure;
  }
}

/**
 * The reply that is arriving. Events are written into the chat's query cache, so the
 * conversation renders from one place; when the stream ends the server's copy replaces it.
 */
/**
 * `openChatId` is the chat on screen; none while a new chat is being created. `onArtifact` is called when
 * the assistant makes or changes a document, but only while its chat is the one on screen.
 */
export function useChatStream(
  openChatId: string | undefined,
  onArtifact?: (artifact: ArtifactRef) => void,
) {
  const queryClient = useQueryClient();
  const onScreen = useRef(openChatId);
  const artifactHandler = useRef(onArtifact);

  // the stream outlives the render that started it: it reads the latest values from here
  useEffect(() => {
    onScreen.current = openChatId;
    artifactHandler.current = onArtifact;
  });

  const controller = useRef<AbortController | null>(null);
  const activeChat = useRef<string | null>(null);
  const [streamingChatId, setStreamingChatId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const edit = (chatId: string, change: (messages: ChatMessage[]) => ChatMessage[]) =>
    queryClient.setQueryData<Chat>(
      chatKey(chatId),
      (chat) => chat && { ...chat, messages: change(chat.messages) },
    );

  const handle = (chatId: string, event: ChatEvent) => {
    if (event.type === "title") {
      queryClient.setQueryData<Chat>(chatKey(chatId), (chat) => {
        if (chat) return { ...chat, title: event.title };
        // Cache entry doesn't exist yet (useChat hasn't fetched); create minimal chat
        return { id: chatId, title: event.title, messages: [] };
      });
      void queryClient.invalidateQueries({ queryKey: LIST_KEY });
    } else if (event.type === "error") {
      setError(event.message);
    } else if (event.type === "artifact") {
      // a new document belongs in the library, whichever chat made it
      void queryClient.invalidateQueries({ queryKey: ARTIFACT_LIST_KEY });
      if (event.artifact.action === "updated") {
        // the open copy is out of date; an open editor is told so it does not overwrite the change
        void queryClient.invalidateQueries({ queryKey: artifactKey(event.artifact.id) });
        notifyAssistantEdit(event.artifact.id);
      }
      if (onScreen.current === chatId) artifactHandler.current?.(event.artifact);
    }
    edit(chatId, (messages) => applyEvent(messages, event));
    // The reply is over once `completed` arrives; the title follows a moment later, then the stream closes.
    if (event.type === "completed" && activeChat.current === chatId) setStreamingChatId(null);
  };

  const run = async (
    chatId: string,
    begin: (messages: ChatMessage[]) => ChatMessage[],
    open: (signal: AbortSignal) => AsyncGenerator<ChatEvent>,
  ) => {
    controller.current?.abort();
    const mine = new AbortController();
    controller.current = mine;
    activeChat.current = chatId;
    setError("");
    setStreamingChatId(chatId);
    edit(chatId, begin);
    const failure = await consume(open(mine.signal), (event) => handle(chatId, event));
    if (failure) {
      setError(failure instanceof ApiError ? failure.message : "The reply was interrupted.");
      edit(chatId, (messages) => settle(messages, "failed"));
    }
    if (controller.current === mine) {
      controller.current = null;
      setStreamingChatId(null);
    }
    // What the server saved is the truth, whether the reply ended, stopped or broke.
    await queryClient.invalidateQueries({ queryKey: chatKey(chatId) });
    void queryClient.invalidateQueries({ queryKey: LIST_KEY });
    // sending links documents to the chat
    void queryClient.invalidateQueries({ queryKey: CHAT_ARTIFACTS_KEY });
  };

  const send = (chatId: string, { attachments, ...body }: SendInput) =>
    run(
      chatId,
      (messages) => [
        ...(body.editMessageId ? messagesBefore(messages, body.editMessageId) : messages),
        pendingMessage(PENDING_USER_ID, "user", body.content, attachments),
        pendingMessage(PENDING_ASSISTANT_ID, "assistant", ""),
      ],
      (signal) => streamMessage(chatId, body, signal),
    );

  const regenerate = (chatId: string, assistantMessageId: string, modelId?: string) =>
    run(
      chatId,
      (messages) => [
        ...messagesBefore(messages, assistantMessageId),
        pendingMessage(PENDING_ASSISTANT_ID, "assistant", ""),
      ],
      (signal) => streamRegenerate(chatId, assistantMessageId, modelId, signal),
    );

  const stop = async (chatId: string) => {
    // The text so far is already shown; mark it, then ask the server to keep it as stopped.
    edit(chatId, (messages) => settle(messages, "stopped"));
    try {
      await stopChat(chatId);
    } catch {
      // A reply that just ended cannot be stopped; the refetch below shows what was saved.
    }
    // The server ends the stream once it has saved the text; closing it here is only a fallback.
    const stopping = controller.current;
    window.setTimeout(() => stopping?.abort(), STOP_GRACE_MS);
  };

  // Opening another chat leaves the reply of the old one to finish on the server.
  useEffect(() => {
    if (activeChat.current !== openChatId) controller.current?.abort();
  }, [openChatId]);

  useEffect(() => () => controller.current?.abort(), []);

  return { streamingChatId, error, send, regenerate, stop, clearError: () => setError("") };
}
