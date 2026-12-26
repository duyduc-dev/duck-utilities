import { replaceEqualDeep, useQuery } from "@tanstack/react-query";
import { getChat } from "@/api/chat";
import type { Chat } from "@/api/chat/models";
import { mergeChat } from "@/utilities/chat";
import { isReceivingHere, keepRelayed } from "@/utilities/chatSync";
import { POLL_INTERVAL_MS } from "@/utilities/jobs";
import { chatKey } from "../service";

/** The copies read from the server, told apart from the changes this tab makes to the cache itself. */
const fromServer = new WeakSet<Chat>();

async function readChat(id: string) {
  const chat = await getChat(id);
  fromServer.add(chat);
  return chat;
}

/**
 * A fetched chat keeps the older pages and the live parts of the replies this tab watched being written. A
 * reply being received, here or passed on by another tab, is not replaced by the server's copy of it, which
 * another window's change can make this tab read at any moment.
 */
function merge(shown: unknown, next: unknown) {
  const before = shown as Chat | undefined;
  const chat = next as Chat;
  if (!before || !fromServer.has(chat)) return replaceEqualDeep(before, mergeChat(before, chat));
  if (isReceivingHere(chat.id)) return before;
  return replaceEqualDeep(before, keepRelayed(before, mergeChat(before, chat)));
}

const isReceiving = (chat: Chat | undefined) =>
  !!chat?.messages.some((message) => message.status === "streaming");

export const useChat = (id: string | undefined) =>
  useQuery({
    queryKey: chatKey(id ?? ""),
    queryFn: () => readChat(id as string),
    enabled: !!id,
    structuralSharing: merge,
    // a fetched copy would take the place of a reply this tab is receiving and drop the rest of its stream
    refetchOnWindowFocus: (query) => !isReceiving(query.state.data),
    refetchOnReconnect: (query) => !isReceiving(query.state.data),
    // A reply still being written (the tab was closed or reloaded mid-reply) is followed until it ends.
    refetchInterval: (query) =>
      query.state.data?.messages.some((message) => message.status === "running")
        ? POLL_INTERVAL_MS
        : false,
  });
