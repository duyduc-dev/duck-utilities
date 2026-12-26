import type { Chat, ChatMessage } from "@/api/chat/models";
import { isRefusal } from "./errorText";
import { POLL_INTERVAL_MS } from "./jobs";

/** Picking a reply up again from the saved chat, after its stream broke. */

const MAX_RETRY_MS = 15_000;

/** Waits, but no longer than until the page is looked at again, the network returns, or `signal` aborts. */
export function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const done = () => {
      window.clearTimeout(timer);
      window.removeEventListener("online", done);
      document.removeEventListener("visibilitychange", woken);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const woken = () => {
      if (document.visibilityState === "visible") done();
    };
    const timer = window.setTimeout(done, ms);
    window.addEventListener("online", done);
    document.addEventListener("visibilitychange", woken);
    signal.addEventListener("abort", done);
    if (signal.aborted) done();
  });
}

/** What is known about the reply that was being received. */
export interface Sent {
  /** The messages there were before it was asked for. */
  knownIds: Set<string>;
  /** Set once the server said it started. */
  replyId?: string;
  /** The text of the user's message; none for a regeneration. */
  content?: string;
}

/** The reply asked for, in the saved chat; undefined when the server never took the request. */
export function findReply(
  chat: Chat,
  { knownIds, replyId, content }: Sent,
): ChatMessage | undefined {
  const { messages } = chat;
  if (replyId) return messages.find((message) => message.id === replyId);
  if (content === undefined) {
    return messages.findLast(
      (message) => message.role === "assistant" && !knownIds.has(message.id),
    );
  }
  const at = messages.findLastIndex(
    (message) =>
      message.role === "user" && !knownIds.has(message.id) && message.content === content,
  );
  return at === -1 ? undefined : messages[at + 1];
}

interface Follow {
  sent: Sent;
  signal: AbortSignal;
  load: () => Promise<Chat>;
  onChat: (chat: Chat) => void;
  onOffline: (offline: boolean) => void;
}

/**
 * Reads the saved chat until the server is done with the reply, waiting out a lost connection. Null when it
 * was given up: aborted, or the server refused to show the chat (a rejected sign-in, a deleted chat).
 */
export async function followReply({ sent, signal, load, onChat, onOffline }: Follow) {
  let retryIn = 1000;
  while (!signal.aborted) {
    try {
      // the API client refreshes an expired token by itself
      const chat = await load();
      if (signal.aborted) break;
      onOffline(false);
      onChat(chat);
      retryIn = 1000;
      const reply = findReply(chat, sent);
      if (reply?.status !== "running") return { reply };
      await pause(POLL_INTERVAL_MS, signal);
    } catch (error) {
      if (isRefusal(error)) return null;
      onOffline(true);
      await pause(retryIn, signal);
      retryIn = Math.min(retryIn * 2, MAX_RETRY_MS);
    }
  }
  return null;
}
