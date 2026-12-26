import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getChat, postBrowserResult, stopChat, streamMessage, streamRegenerate } from "@/api/chat";
import type { ArtifactRef } from "@/api/artifacts/models";
import type {
  Attachment,
  Chat,
  ChatEvent,
  ChatMessage,
  SendMessageRequest,
} from "@/api/chat/models";
import type { LimitReached } from "@/api/usage/models";
import { useAuthStore } from "@/hooks/useAuthStore";
import { useBrowserApprovals } from "@/hooks/useBrowserApprovals";
import { browserCaptureDeps } from "@/hooks/browserCaptureDeps";
import { useBrowserCaptures } from "@/hooks/useBrowserCaptures";
import { useBrowserMode } from "@/hooks/useBrowserMode";
import { BarState, BrowserMode } from "@/lib/browser/models";
import { askExtension, setBar } from "@/lib/browser/service";
import { ApiError } from "@/lib/http";
import {
  artifactKey,
  CHAT_ARTIFACTS_KEY,
  LIST_KEY as ARTIFACT_LIST_KEY,
} from "@/queries/artifacts/service";
import { syncClient } from "@/lib/sync/client";
import type { Relay } from "@/lib/sync/models";
import { scopeOf } from "@/lib/sync/token";
import { notifyAssistantEdit } from "@/utilities/artifactSessions";
import { chatKey, refreshChatList } from "@/queries/chat/service";
import { refreshMemory } from "@/queries/memory/service";
import { USAGE_KEY } from "@/queries/usage/service";
import {
  applyEvent,
  messagesBefore,
  PENDING_ASSISTANT_ID,
  PENDING_USER_ID,
  pendingMessage,
  settle,
  withBrowserPage,
} from "@/utilities/chat";
import i18n from "@/i18n";
import { markArrival } from "@/utilities/arrivals";
import { RELAY_REPEAT_MS, relayOf, startReceiving } from "@/utilities/chatSync";
import {
  finishCapture,
  isPreviewing,
  startLiveCapture,
  stepEnded,
  stepStarted,
} from "@/utilities/browserCapture";
import { answerBrowserRequest } from "@/utilities/browserRequests";
import { saveDraft } from "@/utilities/draft";
import { isRefusal, RECONNECTING, sayError, UNFINISHED } from "@/utilities/errorText";
import { findReply, followReply, type Sent } from "@/utilities/streamRecovery";
import { limitReached } from "@/utilities/usageLimit";

export interface SendInput extends SendMessageRequest {
  /** Shown at once, before the server confirms the message. */
  attachments?: Attachment[];
  /** Called when a used-up limit refused the message, to give its text back. */
  onLimited?: () => void;
}

const STOP_GRACE_MS = 3000;
/** Back on the page, how long a stream may stay silent before the saved chat is read instead. */
const SILENCE_MS = 8000;
/** A shorter absence does not break a connection. */
const AWAY_MS = 3000;

const isAbort = (error: unknown) => error instanceof DOMException && error.name === "AbortError";

const accessToken = () => useAuthStore.getState().tokens?.accessToken;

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

/** One request for a reply. */
interface Request {
  chatId: string;
  begin: (messages: ChatMessage[]) => ChatMessage[];
  open: (signal: AbortSignal) => AsyncGenerator<ChatEvent>;
  /** The text of the user's message; none for a regeneration. */
  content?: string;
  modelId?: string;
  onLimited?: () => void;
  /** The extension was there when this was asked; the same goes for the try that recovers it. */
  browserConnected?: boolean;
  /** Already a regeneration made to recover: there is no second one. */
  recovering?: boolean;
}

/** What is being received now. */
interface Live {
  chatId: string;
  sent: Sent;
  stream: AbortController;
  lastEventAt: number;
}

/** Whether the server is done with the reply being received; false while it cannot be asked. */
async function isOverOnServer({ chatId, sent }: Live) {
  try {
    const reply = findReply(await getChat(chatId), sent);
    return !!reply && reply.status !== "running";
  } catch {
    return false;
  }
}

/** The request that writes one reply again, in its place. */
function regenerationOf(
  chatId: string,
  replyId: string,
  modelId: string | undefined,
  browserConnected: boolean | undefined,
): Request {
  return {
    chatId,
    modelId,
    browserConnected,
    begin: (messages) => [
      ...messagesBefore(messages, replyId),
      pendingMessage(PENDING_ASSISTANT_ID, "assistant", ""),
    ],
    open: (signal) => streamRegenerate(chatId, replyId, { modelId, browserConnected }, signal),
  };
}

/**
 * The reply that is arriving. Events are written into the chat's query cache, so the
 * conversation renders from one place; when the stream ends the server's copy replaces it. A stream that
 * breaks is not an error by itself: the server goes on writing, so the saved reply is followed instead.
 *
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
  const live = useRef<Live | null>(null);
  /** The run the user stopped: its stream ending early is what they asked for. */
  const stopped = useRef<AbortController | null>(null);
  const [streamingChatId, setStreamingChatId] = useState<string | null>(null);
  const [error, setError] = useState("");
  /** Set when a used-up limit refused the last message. */
  const [limit, setLimit] = useState<LimitReached | null>(null);
  /** Set with an error when the message never reached the server, so it can be sent again. */
  const [retry, setRetry] = useState<(() => void) | null>(null);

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
      refreshChatList(queryClient, chatId);
    } else if (event.type === "memory") {
      void refreshMemory(queryClient);
    } else if (event.type === "artifact") {
      // a new document belongs in the library, whichever chat made it
      void queryClient.invalidateQueries({ queryKey: ARTIFACT_LIST_KEY });
      if (event.artifact.action === "updated") {
        // the open copy is out of date; an open editor is told so it does not overwrite the change
        void queryClient.invalidateQueries({
          queryKey: artifactKey(event.artifact.id),
        });
        notifyAssistantEdit(event.artifact.id);
      }
      if (onScreen.current === chatId) artifactHandler.current?.(event.artifact);
    }
    edit(chatId, (messages) => applyEvent(messages, event));
    // The reply is over once `completed` arrives; the title follows a moment later, then the stream closes.
    if (event.type === "completed" && activeChat.current === chatId) setStreamingChatId(null);
  };

  /** Passes the reply being received to the other tabs, under the account it was asked for. */
  const passOn = (chatId: string, scope: string | null, replyId: string | undefined) => {
    if (!scope || !replyId) return;
    const relay = relayOf(queryClient.getQueryData<Chat>(chatKey(chatId)), replyId);
    if (relay) syncClient().post({ type: "relay", scope, relay });
  };

  const offerSendAgain = (request: Request, sent: Sent) =>
    setRetry(() => () => void sendAgain(request, sent));

  const run = async (request: Request): Promise<void> => {
    const { chatId, begin, open, content, modelId, recovering } = request;
    controller.current?.abort();
    const mine = new AbortController();
    controller.current = mine;
    activeChat.current = chatId;
    setError("");
    setLimit(null);
    setRetry(null);
    setStreamingChatId(chatId);
    // a read already on its way would bring the chat from before this request
    void queryClient.cancelQueries({ queryKey: chatKey(chatId) });
    const doneReceiving = startReceiving(chatId);
    const scope = scopeOf(accessToken());
    const known = queryClient.getQueryData<Chat>(chatKey(chatId))?.messages ?? [];
    const sent: Sent = {
      knownIds: new Set(known.map((message) => message.id)),
      content,
    };
    edit(chatId, begin);

    // the stream can be given up on its own, to read the saved chat instead
    const stream = new AbortController();
    mine.signal.addEventListener("abort", () => stream.abort());
    const current: Live = { chatId, sent, stream, lastEventAt: 0 };
    live.current = current;

    let token = accessToken();
    let completed = false;
    let serverFailed = false;
    // the run asked the extension for something: the bar over its page is set to idle when the run ends
    let usedBrowser = false;
    // a reply can be silent for long: a tab that joins meanwhile still gets it
    const repeat = window.setInterval(() => {
      if (!completed) passOn(chatId, scope, sent.replyId);
    }, RELAY_REPEAT_MS);
    const failure = await consume(open(stream.signal), (event) => {
      // the token the stream was opened with: opening it may have refreshed an older one
      if (!sent.replyId) token = accessToken();
      current.lastEventAt = Date.now();
      if (event.type === "message_started") {
        sent.replyId = event.assistantMessageId;
        if (content !== undefined) saveDraft("unsent", "");
      }
      if (event.type === "completed") completed = true;
      if (event.type === "error") serverFailed = true;
      if (event.type === "browser_request") {
        // the assistant wants something in the user's browser; only the tab receiving the reply does it
        const messageId = sent.replyId;
        if (messageId) {
          usedBrowser = true;
          // the pictures of the tab come while a step runs, and a moment after
          stepStarted(messageId);
          startLiveCapture(messageId, browserCaptureDeps);
          void answerBrowserRequest(
            event,
            { chatId, messageId },
            {
              run: askExtension,
              ask: useBrowserApprovals.getState().ask,
              decide: useBrowserApprovals.getState().decide,
              isAuto: () => useBrowserMode.getState().mode !== BrowserMode.Manual,
              isPreviewing,
              bar: (state) =>
                setBar(
                  state,
                  state === BarState.NeedsYou ? i18n.t("chat:browser.bar.needsYou") : undefined,
                ),
              post: (result) => postBrowserResult(chatId, messageId, result).catch(() => {}),
              onPage: (action, tab) => {
                useBrowserCaptures.getState().noteTab(messageId, tab);
                edit(chatId, (messages) =>
                  withBrowserPage(messages, messageId, action, {
                    title: tab.title,
                    url: tab.url,
                  }),
                );
              },
            },
          ).finally(() => stepEnded(messageId));
        }
        return;
      }
      handle(chatId, event);
      // the reply is whole and saved: the server's copy is as good as this one
      if (event.type === "completed") doneReceiving();
      if (event.type !== "title") passOn(chatId, scope, sent.replyId);
    });
    window.clearInterval(repeat);
    // the run is over: no click or typing is waiting for the user any more
    useBrowserApprovals.getState().endRun(chatId);
    doneReceiving();
    if (scope && sent.replyId) {
      const relay: Relay = { kind: "end", chatId, replyId: sent.replyId };
      syncClient().post({ type: "relay", scope, relay });
    }
    if (live.current === current) live.current = null;

    if (!mine.signal.aborted && stopped.current !== mine && !completed) {
      if (serverFailed) {
        setError(UNFINISHED);
      } else if (failure && isRefusal(failure) && !sent.replyId && !isSignIn(failure)) {
        // refused before anything happened
        const reached = limitReached(failure);
        if (reached) {
          setLimit(reached);
          request.onLimited?.();
        } else {
          setError(sayError(failure));
        }
        edit(chatId, () => known);
        // only "a reply is still being written" can pass on another try
        if (content !== undefined && (failure as ApiError).httpStatus === 409) {
          offerSendAgain(request, sent);
        }
      } else {
        const again = await recover(
          request,
          sent,
          mine,
          () => token !== accessToken() || isSignIn(failure),
        );
        if (again) return run(again);
      }
    }

    // the reply is over for good (a try to recover it returned above): the live pictures stop
    if (sent.replyId) void finishCapture(sent.replyId, chatId, browserCaptureDeps);
    if (usedBrowser) setBar(BarState.Idle);

    if (controller.current === mine) {
      controller.current = null;
      setStreamingChatId(null);
    }
    // What the server saved is the truth, whether the reply ended, stopped or broke.
    await queryClient.invalidateQueries({ queryKey: chatKey(chatId) });
    refreshChatList(queryClient, chatId);
    // the reply was counted against the limits
    void queryClient.invalidateQueries({ queryKey: USAGE_KEY });
    // sending links documents to the chat
    void queryClient.invalidateQueries({ queryKey: CHAT_ARTIFACTS_KEY });

    /** Follows the saved reply. Returns the request to make when it has to be written again. */
    async function recover(
      original: Request,
      asked: Sent,
      owner: AbortController,
      expired: () => boolean,
    ): Promise<Request | null> {
      const outcome = await followReply({
        sent: asked,
        signal: owner.signal,
        load: () => getChat(chatId),
        onChat: (chat) => queryClient.setQueryData<Chat>(chatKey(chatId), chat),
        onOffline: (offline) => setError(offline ? RECONNECTING : ""),
      });
      if (owner.signal.aborted) return null;
      if (!outcome) {
        edit(chatId, (messages) => settle(messages, "failed"));
        return null;
      }

      const { reply } = outcome;
      if (!reply) {
        // never taken by the server: offered again, not sent by itself
        setError(content === undefined ? UNFINISHED : "errors:notSent");
        if (content !== undefined) offerSendAgain(original, asked);
        return null;
      }
      if (content !== undefined) saveDraft("unsent", "");
      if (reply.status === "completed") return null;
      if (expired() && !recovering) {
        return {
          ...regenerationOf(chatId, reply.id, modelId, original.browserConnected),
          recovering: true,
        };
      }
      // stopped from somewhere else is not a failure
      if (reply.status === "failed") setError(UNFINISHED);
      return null;
    }
  };

  /** Looks once more before sending: an earlier try may have reached the server after all. */
  const sendAgain = async (request: Request, sent: Sent) => {
    setError("");
    setRetry(null);
    try {
      const chat = await getChat(request.chatId);
      queryClient.setQueryData<Chat>(chatKey(request.chatId), chat);
      if (findReply(chat, sent)) return;
    } catch (failure) {
      setError(sayError(failure));
      offerSendAgain(request, sent);
      return;
    }
    await run(request);
  };

  const send = (chatId: string, { attachments, onLimited, ...body }: SendInput) =>
    run({
      chatId,
      onLimited,
      content: body.content,
      modelId: body.modelId,
      browserConnected: body.browserConnected,
      begin: (messages) => {
        // the two messages this adds fade in; the history does not
        markArrival(PENDING_USER_ID);
        markArrival(PENDING_ASSISTANT_ID);
        return [
          ...(body.editMessageId ? messagesBefore(messages, body.editMessageId) : messages),
          pendingMessage(PENDING_USER_ID, "user", body.content, attachments),
          pendingMessage(PENDING_ASSISTANT_ID, "assistant", ""),
        ];
      },
      open: (signal) => streamMessage(chatId, body, signal),
    });

  const regenerate = (
    chatId: string,
    assistantMessageId: string,
    modelId?: string,
    browserConnected?: boolean,
  ) => run(regenerationOf(chatId, assistantMessageId, modelId, browserConnected));

  const stop = async (chatId: string) => {
    // The text so far is already shown; mark it, then ask the server to keep it as stopped.
    edit(chatId, (messages) => settle(messages, "stopped"));
    const stopping = controller.current;
    stopped.current = stopping;
    // nothing is streaming while the saved reply is being followed: stop following at once
    if (!live.current) stopping?.abort();
    try {
      await stopChat(chatId);
    } catch {
      // A reply that just ended cannot be stopped; the refetch below shows what was saved.
    }
    // The server ends the stream once it has saved the text; closing it here is only a fallback.
    window.setTimeout(() => stopping?.abort(), STOP_GRACE_MS);
  };

  // A phone that slept or switched apps can leave a stream that neither delivers nor fails.
  useEffect(() => {
    let hiddenAt = 0;
    let timer: number | undefined;
    const check = async () => {
      const current = live.current;
      if (!current) return;
      const since = Date.now();
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (current.lastEventAt < since) current.stream.abort();
      }, SILENCE_MS);
      // the server is done with it, yet the stream has not said so
      if ((await isOverOnServer(current)) && live.current === current) {
        await new Promise((resolve) => window.setTimeout(resolve, 500));
        if (live.current === current) current.stream.abort();
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt >= AWAY_MS) void check();
    };
    const handleOnline = () => void check();
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("online", handleOnline);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("online", handleOnline);
    };
  }, []);

  // Opening another chat leaves the reply of the old one to finish on the server.
  useEffect(() => {
    if (activeChat.current !== openChatId) controller.current?.abort();
  }, [openChatId]);

  useEffect(() => () => controller.current?.abort(), []);

  const clearError = () => {
    setError("");
    setLimit(null);
    setRetry(null);
  };

  return {
    streamingChatId,
    error,
    limit,
    retry,
    send,
    regenerate,
    stop,
    clearError,
  };
}

const isSignIn = (failure: unknown) => failure instanceof ApiError && failure.httpStatus === 401;
