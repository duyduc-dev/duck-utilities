import dayjs from "@/lib/dayjs";
import type { ChatSummary, ChatSummaryPage } from "@/api/chat/models";

/**
 * The loaded pages brought up to date with the newest page read again. The list is ordered by when a chat was
 * last updated, so what changed is at its head: chats that moved there leave their old place, the ones the
 * head pushed down stay, and one that should be in the head and is not was deleted.
 */
export function mergeHead(pages: ChatSummaryPage[], head: ChatSummaryPage): ChatSummaryPage[] {
  // everything fits in the head: it is the whole list
  if (head.nextCursor === null) return [head];

  const fresh = new Set(head.items.map((chat) => chat.id));
  const loaded = pages.flatMap((page) => page.items);
  // nothing in common: too much changed to tell what lies between, so the list starts again
  if (!loaded.some((chat) => fresh.has(chat.id))) return [head];

  const end = dayjs(head.items[head.items.length - 1].updatedAt).valueOf();
  const older = (chat: ChatSummary) =>
    !fresh.has(chat.id) && dayjs(chat.updatedAt).valueOf() <= end;

  return pages.map((page, index) => ({
    ...page,
    items: [...(index === 0 ? head.items : []), ...page.items.filter(older)],
  }));
}

export const changeChats = (
  pages: ChatSummaryPage[],
  change: (chats: ChatSummary[]) => ChatSummary[],
): ChatSummaryPage[] => pages.map((page) => ({ ...page, items: change(page.items) }));

/** The chats of all pages, each once. */
export function chatsOf(pages: ChatSummaryPage[]): ChatSummary[] {
  const byId = new Map<string, ChatSummary>();
  for (const page of pages) {
    for (const chat of page.items) if (!byId.has(chat.id)) byId.set(chat.id, chat);
  }
  return [...byId.values()];
}
