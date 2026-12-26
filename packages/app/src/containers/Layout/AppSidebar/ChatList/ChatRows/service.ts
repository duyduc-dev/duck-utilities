import { defaultRangeExtractor, type Range, type VirtualItem } from "@tanstack/react-virtual";
import type { ChatSummary } from "@/api/chat/models";
import { groupChats } from "@/utilities/chat";
import type { Row } from "./models";

export function rowsOf(chats: ChatSummary[], hasMore: boolean): Row[] {
  const rows = groupChats(chats).flatMap(({ label, chats: inGroup }): Row[] => [
    { key: label, type: "heading", label },
    ...inGroup.map((chat): Row => ({ key: chat.id, type: "chat", chat })),
  ]);
  return hasMore ? [...rows, { key: "more", type: "more" }] : rows;
}

/**
 * How far the rows in view moved when the list changed: the middle one of their moves, so that a chat that
 * jumped to the top does not take the view with it.
 */
export function shiftOf(before: ReadonlyMap<string, number>, after: ReadonlyMap<string, number>) {
  const moves = [...before]
    .flatMap(([key, start]) => {
      const now = after.get(key);
      return now === undefined ? [] : [now - start];
    })
    .sort((a, b) => a - b);
  return moves.length > 0 ? moves[Math.floor(moves.length / 2)] : 0;
}

/** The rows near the view and, out of it, the one last used. */
export function indexesToDraw(range: Range, rows: Row[], kept: string | undefined) {
  const indexes = defaultRangeExtractor(range);
  const at = rows.findIndex((row) => row.key === kept);
  return at === -1 || indexes.includes(at) ? indexes : [...indexes, at].sort((a, b) => a - b);
}

/** Where each of these rows starts, by its key. */
export const startsOf = (items: VirtualItem[]): Map<string, number> =>
  new Map(items.map((item) => [String(item.key), item.start]));

/** The same, for those of them that can be seen. */
export const visibleStarts = (items: VirtualItem[], top: number, height: number) =>
  startsOf(items.filter((item) => item.end > top && item.start < top + height));
