import { useQuery } from "@tanstack/react-query";
import { getChat } from "@/api/chat";
import { POLL_INTERVAL_MS } from "@/utilities/jobs";
import { chatKey } from "../service";

export const useChat = (id: string | undefined) =>
  useQuery({
    queryKey: chatKey(id ?? ""),
    queryFn: () => getChat(id as string),
    enabled: !!id,
    // A reply still being written (the tab was closed or reloaded mid-reply) is followed until it ends.
    refetchInterval: (query) =>
      query.state.data?.messages.some((message) => message.status === "running")
        ? POLL_INTERVAL_MS
        : false,
  });
