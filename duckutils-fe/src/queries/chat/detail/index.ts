import { replaceEqualDeep, useQuery } from "@tanstack/react-query";
import { getChat } from "@/api/chat";
import type { Chat } from "@/api/chat/models";
import { mergeChat } from "@/utilities/chat";
import { POLL_INTERVAL_MS } from "@/utilities/jobs";
import { chatKey } from "../service";

/** A fetched chat keeps the older pages and the live parts of the replies this tab watched being written. */
const merge = (shown: unknown, fetched: unknown) =>
  replaceEqualDeep(shown, mergeChat(shown as Chat | undefined, fetched as Chat));

const isReceiving = (chat: Chat | undefined) =>
  !!chat?.messages.some((message) => message.status === "streaming");

export const useChat = (id: string | undefined) =>
  useQuery({
    queryKey: chatKey(id ?? ""),
    queryFn: () => getChat(id as string),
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
