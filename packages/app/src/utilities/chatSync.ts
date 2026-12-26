import type { Chat, ChatMessage } from "@/api/chat/models";
import type { Relay } from "@/lib/sync/models";

/** How long a relayed reply outranks the saved copy after the last word of it came. */
const RELAY_FRESH_MS = 8000;
/** The sending tab repeats a silent reply this often, for tabs that joined late. */
export const RELAY_REPEAT_MS = 3000;

/** The chats whose reply this tab is receiving itself: nothing else may write over them. */
const receiving = new Map<string, symbol>();
/** The replies another tab is passing on, and until when. */
const relayed = new Map<string, number>();

export function startReceiving(chatId: string) {
  const owner = Symbol();
  receiving.set(chatId, owner);
  return () => {
    // a newer request for the same chat owns it now
    if (receiving.get(chatId) === owner) receiving.delete(chatId);
  };
}

export const isReceivingHere = (chatId: string) => receiving.has(chatId);

export const isReceivingAny = () => receiving.size > 0;

export const markRelayed = (replyId: string) => relayed.set(replyId, Date.now() + RELAY_FRESH_MS);

export const dropRelayed = (replyId: string) => relayed.delete(replyId);

/** The saved chat, but for a reply another tab is passing on: the server's copy of one lags behind it. */
export function keepRelayed(shown: Chat, fetched: Chat): Chat {
  const byId = new Map(shown.messages.map((message) => [message.id, message]));
  return {
    ...fetched,
    messages: fetched.messages.map((message) =>
      message.status === "running" && (relayed.get(message.id) ?? 0) > Date.now()
        ? (byId.get(message.id) ?? message)
        : message,
    ),
  };
}

/** What to pass on about the reply `replyId`; null while the chat does not hold it. */
export function relayOf(chat: Chat | undefined, replyId: string): Relay | null {
  const messages = chat?.messages ?? [];
  const at = messages.findIndex((message) => message.id === replyId);
  if (!chat || at === -1) return null;
  const start = messages[at - 1]?.role === "user" ? at - 1 : at;
  const tail: ChatMessage[] = messages
    .slice(start, at + 1)
    // to the other tab the reply is one being written elsewhere
    .map((message) =>
      message.status === "streaming" ? { ...message, status: "running" } : message,
    );
  return { kind: "reply", chatId: chat.id, after: messages[start - 1]?.id ?? null, messages: tail };
}

/**
 * `chat` with a relayed reply in place, and whatever it replaced gone (an edit, a regeneration). Null when
 * it cannot be placed: the chat here is behind.
 */
export function applyRelay(chat: Chat, { after, messages }: Extract<Relay, { kind: "reply" }>) {
  const indexOf = (id: string) => chat.messages.findIndex((message) => message.id === id);
  let start = indexOf(messages[0].id);
  if (start === -1) {
    const reply = indexOf(messages[messages.length - 1].id);
    if (reply !== -1) start = Math.max(0, reply - messages.length + 1);
    else if (after !== null && indexOf(after) !== -1) start = indexOf(after) + 1;
    else if (after === null && chat.messages.length === 0) start = 0;
    else return null;
  }
  return { ...chat, messages: [...chat.messages.slice(0, start), ...messages] };
}
