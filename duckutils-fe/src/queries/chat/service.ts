import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { listChatPage } from "@/api/chat";
import type { ChatPages, ChatSummary } from "@/api/chat/models";
import { changeChats, mergeHead } from "@/utilities/chatList";

export const MODELS_KEY = ["chat", "models"];
/** Every query of the chats. */
export const CHATS_KEY = ["chat"];
export const LIST_KEY = ["chat", "list"];

/** Waited before looking again, while a page is still being read. */
const BUSY_MS = 200;

/** The lists being brought up to date; true when something changed again meanwhile. */
const refreshing = new Map<string, boolean>();

export const listKey = (query: string) => [...LIST_KEY, query];
export const chatKey = (id: string) => ["chat", "item", id];

const queryOf = (key: QueryKey) => String(key[LIST_KEY.length]);

/**
 * Reads the head of one list again and merges it in. A chat that changed further down without moving (its
 * title) has its own page read again as well.
 */
export async function refreshList(
  queryClient: QueryClient,
  key: QueryKey,
  changedId?: string | null,
) {
  const name = JSON.stringify(key);
  if (refreshing.has(name)) {
    refreshing.set(name, true);
    return;
  }
  refreshing.set(name, false);
  try {
    const query = queryOf(key);
    const head = await listChatPage(query, null);
    const loaded = queryClient.getQueryData<ChatPages>(key);
    let extra: ChatSummary[] = [];
    if (loaded && changedId && !head.items.some((chat) => chat.id === changedId)) {
      const at = loaded.pages.findIndex((page) => page.items.some((chat) => chat.id === changedId));
      if (at > 0) extra = (await listChatPage(query, loaded.pageParams[at])).items;
    }

    // a page on its way would be added to the list as it was before this
    while (queryClient.getQueryState(key)?.fetchStatus === "fetching") {
      await new Promise((resolve) => setTimeout(resolve, BUSY_MS));
    }
    const titles = new Map(extra.map((chat) => [chat.id, chat.title]));
    queryClient.setQueryData<ChatPages>(key, (data) => {
      if (!data) return data;
      const merged = changeChats(mergeHead(data.pages, head), (chats) =>
        chats.map((chat) => ({
          ...chat,
          title: titles.get(chat.id) ?? chat.title,
        })),
      );
      return {
        pages: merged,
        pageParams: data.pageParams.slice(0, merged.length),
      };
    });
  } catch {
    // what is on screen stays; the next change tries again
  } finally {
    const again = refreshing.get(name);
    refreshing.delete(name);
    if (again) void refreshList(queryClient, key);
  }
}

/** Something about the chats changed: the lists on screen read their head again, the others are dropped. */
export function refreshChatList(queryClient: QueryClient, changedId?: string | null) {
  for (const query of queryClient.getQueryCache().findAll({ queryKey: LIST_KEY })) {
    if (query.getObserversCount() === 0 || !query.state.data) {
      // nobody is looking: it is read anew when somebody does (a first read on its way is started again)
      void queryClient.resetQueries({ queryKey: query.queryKey, exact: true });
    } else void refreshList(queryClient, query.queryKey, changedId);
  }
}

/** Changes chats in every loaded list at once, ahead of the server's answer to a refresh. */
export function editChatList(
  queryClient: QueryClient,
  change: (chats: ChatSummary[]) => ChatSummary[],
) {
  queryClient.setQueriesData<ChatPages>(
    { queryKey: LIST_KEY },
    (data) => data && { ...data, pages: changeChats(data.pages, change) },
  );
}
