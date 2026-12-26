import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { ArrowDownIcon, SpinnerIcon } from "@phosphor-icons/react";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { ChatMessage } from "@/api/chat/models";
import type { History } from "@/app/Chat/models";
import { Button } from "@duckutils/ui-kit/components/Button";
import { PENDING_USER_ID } from "@/utilities/chat";
import { AT_END_PX, ESTIMATED_ROW_PX, LOAD_OLDER_PX, OVERSCAN_ROWS, ROW_GAP_PX } from "./constants";
import { MessageRow, type MessageActionsProps } from "./MessageRow";
import { buildRangeExtractor } from "./service";
import { useT } from "@/i18n";

interface MessageListProps extends MessageActionsProps {
  /** The newest messages and as many older pages as have been loaded. */
  messages: ChatMessage[];
  history: History;
  onWidgetSend: (text: string) => void;
}

/** Renders only the rows near the view. Mount one per chat: it opens at the latest message. */
export function MessageList({ messages, history, onWidgetSend, ...actions }: MessageListProps) {
  const { t } = useT();
  const scroller = useRef<HTMLDivElement>(null);
  const [away, setAway] = useState(false);
  const [kept, setKept] = useState<ReadonlySet<string>>(new Set());
  const latestReply = messages.findLastIndex((message) => message.role === "assistant");
  const firstId = messages[0]?.id;
  // the message just sent and the reply it waits for
  const justSent = messages.at(-2)?.id === PENDING_USER_ID;
  const virtualizer = useVirtualizer({
    count: messages.length,
    getScrollElement: () => scroller.current,
    getItemKey: (index) => messages[index].id,
    estimateSize: () => ESTIMATED_ROW_PX,
    gap: ROW_GAP_PX,
    paddingStart: 24,
    paddingEnd: 8,
    overscan: OVERSCAN_ROWS,
    rangeExtractor: buildRangeExtractor(messages, kept),
    // older pages are added above without moving what is read; a reply is followed only from the end
    anchorTo: "end",
    followOnAppend: true,
    scrollEndThreshold: AT_END_PX,
  });

  // A row wholly above the view that changes height (measured late, an image or widget arriving) moves the
  // scroll by as much, scrolling up included, which the library leaves out. One that reaches into the view,
  // such as a growing reply, does not.
  useLayoutEffect(() => {
    virtualizer.shouldAdjustScrollPositionOnItemSizeChange = (row, _delta, instance) =>
      row.end <= (instance.scrollOffset ?? 0);
  }, [virtualizer]);

  const handleKeep = (id: string) =>
    setKept((current) => (current.has(id) ? current : new Set(current).add(id)));

  const loadOlderIfNear = () => {
    const el = scroller.current;
    if (el && el.scrollTop < LOAD_OLDER_PX && history.hasMore && !history.failed) history.onLoad();
  };

  function handleScroll() {
    // read from the element: the virtualizer may not have seen this scroll yet
    const el = scroller.current;
    if (el) setAway(el.scrollHeight - el.scrollTop - el.clientHeight > AT_END_PX);
    loadOlderIfNear();
  }

  function handleJump() {
    virtualizer.scrollToEnd();
  }

  useLayoutEffect(() => {
    virtualizer.scrollToEnd();
  }, [virtualizer]);

  // sending goes to the end, wherever the reader was
  useLayoutEffect(() => {
    if (justSent) virtualizer.scrollToEnd();
  }, [justSent, virtualizer]);

  // a first page shorter than the view cannot be scrolled to ask for more
  const fillView = useEffectEvent(loadOlderIfNear);
  useEffect(() => fillView(), [firstId, history.hasMore]);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {history.loading ? (
        <p
          role="status"
          className="absolute inset-x-0 top-2 z-10 mx-auto flex w-fit items-center gap-2 rounded-full border bg-background px-3 py-1 text-xs text-muted-foreground"
        >
          <SpinnerIcon aria-hidden className="size-3.5 animate-spin" />
          {t("chat:messages.loadingEarlier")}
        </p>
      ) : history.failed ? (
        <div className="absolute inset-x-0 top-2 z-10 mx-auto w-fit">
          <Button variant="outline" size="sm" onClick={history.onLoad}>
            {t("chat:messages.earlierFailed")}
          </Button>
        </div>
      ) : null}
      <div
        ref={scroller}
        onScroll={handleScroll}
        // the list keeps the reading position itself; the browser doing it too would move twice
        className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 [overflow-anchor:none]"
      >
        <div
          role="log"
          aria-label={t("chat:messages.conversation")}
          aria-live="polite"
          className="relative mt-auto w-full shrink-0"
          style={{ height: virtualizer.getTotalSize() }}
        >
          {virtualizer.getVirtualItems().map((row) => {
            const message = messages[row.index];
            return (
              <div
                key={row.key}
                ref={virtualizer.measureElement}
                data-index={row.index}
                data-message-id={message.id}
                className="absolute left-0 w-full"
                // not a transform: that would pin a dialog opened from inside a row to the row
                style={{ top: row.start }}
              >
                <MessageRow
                  {...actions}
                  message={message}
                  canRetry={!actions.busy && row.index === messages.length - 1}
                  answer={messages[row.index + 1]?.content}
                  onWidgetSend={
                    row.index === latestReply && !actions.busy ? onWidgetSend : undefined
                  }
                  onKeep={handleKeep}
                />
              </div>
            );
          })}
        </div>
      </div>
      {away ? (
        <Button
          variant="outline"
          size="icon-sm"
          aria-label={t("chat:messages.jump")}
          className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-background shadow-md"
          onClick={handleJump}
        >
          <ArrowDownIcon aria-hidden />
        </Button>
      ) : null}
    </div>
  );
}
