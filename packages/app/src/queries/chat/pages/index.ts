import { useEffect } from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { listChatPage } from "@/api/chat";
import { chatsOf } from "@/utilities/chatList";
import { listKey, refreshList } from "../service";

/** The chats, newest first, a page at a time. */
export function useChatPages(search: string) {
  const queryClient = useQueryClient();
  const result = useInfiniteQuery({
    queryKey: listKey(search),
    queryFn: ({ pageParam }) => listChatPage(search, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    // reading again by itself would read every loaded page: changes are merged in from the head instead
    staleTime: Infinity,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    // a search typed over shows the previous answer until its own arrives
    placeholderData: (previous) => previous,
  });

  // back on the list or the window: what changed unheard is at the head
  useEffect(() => {
    const refresh = () => {
      const key = listKey(search);
      if (queryClient.getQueryData(key)) void refreshList(queryClient, key);
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") refresh();
    };
    refresh();
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [queryClient, search]);

  return { ...result, chats: result.data && chatsOf(result.data.pages) };
}
