import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { ChatSummary } from "@/api/chat/models";
import { SidebarMenu } from "@duckutils/ui-kit/components/Sidebar";
import { ChatRow } from "./ChatRow";
import { indexesToDraw, rowsOf, shiftOf, startsOf, visibleStarts } from "./service";

const ROW_PX = 32;
const OVERSCAN_ROWS = 8;
/** The next page is asked for when this few rows are left below the view. */
const NEAR_END_ROWS = 8;

interface ChatRowsProps {
  chats: ChatSummary[];
  openId: string | undefined;
  scroller: RefObject<HTMLDivElement | null>;
  hasMore: boolean;
  loadingMore: boolean;
  /** The next page could not be read: asked again on request only. */
  failed: boolean;
  onMore: () => void;
  onDeleted: (id: string) => void;
}

/** The chats under their days, only those near the view drawn. */
export function ChatRows({
  chats,
  openId,
  scroller,
  hasMore,
  loadingMore,
  failed,
  onMore,
  onDeleted,
}: ChatRowsProps) {
  const rows = rowsOf(chats, hasMore);
  // the row last used stays drawn out of view: it holds the focus, a title being typed or a question
  const [kept, setKept] = useState<string>();
  /** Where the rows in view were, before the list changed. */
  const seen = useRef(new Map<string, number>());

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroller.current,
    getItemKey: (index) => rows[index].key,
    estimateSize: () => ROW_PX,
    overscan: OVERSCAN_ROWS,
    rangeExtractor: (range) => indexesToDraw(range, rows, kept),
  });
  const items = virtualizer.getVirtualItems();

  const lastIndex = items.at(-1)?.index ?? -1;
  const nearEnd = hasMore && lastIndex >= rows.length - NEAR_END_ROWS;
  const keys = rows.map((row) => row.key).join();

  useEffect(() => {
    if (nearEnd && !loadingMore && !failed) onMore();
  }, [nearEnd, loadingMore, failed, onMore]);

  // chats arriving above the view must not move what is being read; at the very top they are shown
  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element || element.scrollTop < ROW_PX) return;
    const shift = shiftOf(seen.current, startsOf(virtualizer.measurementsCache));
    if (shift !== 0) element.scrollTop += shift;
  }, [keys, scroller, virtualizer]);

  // where the rows in view are now, for the next change to be measured against
  useLayoutEffect(() => {
    const element = scroller.current;
    seen.current = visibleStarts(items, element?.scrollTop ?? 0, element?.clientHeight ?? 0);
  });

  return (
    <SidebarMenu className="relative" style={{ height: virtualizer.getTotalSize() }}>
      {items.map((item) => (
        <ChatRow
          key={item.key}
          row={rows[item.index]}
          index={item.index}
          start={item.start}
          measureRef={virtualizer.measureElement}
          openId={openId}
          failed={failed}
          onKeep={setKept}
          onMore={onMore}
          onDeleted={onDeleted}
        />
      ))}
    </SidebarMenu>
  );
}
