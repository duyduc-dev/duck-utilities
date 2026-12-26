import { lazy, Suspense } from "react";
import { SidebarGroupLabel, SidebarMenuItem } from "@duckutils/ui-kit/components/Sidebar";
import { useT } from "@/i18n";
import type { Row } from "../models";
import { ChatListItem } from "./ChatListItem";

const MoreRow = lazy(() => import("./MoreRow").then((module) => ({ default: module.MoreRow })));

interface ChatRowProps {
  row: Row;
  index: number;
  /** Pixels from the top of the list. */
  start: number;
  /** Reports the drawn height to the list. */
  measureRef: (element: Element | null) => void;
  openId: string | undefined;
  failed: boolean;
  onKeep: (key: string) => void;
  onMore: () => void;
  onDeleted: (id: string) => void;
}

/** One line of the list, at its place in it. */
export function ChatRow({
  row,
  index,
  start,
  measureRef,
  openId,
  failed,
  onKeep,
  onMore,
  onDeleted,
}: ChatRowProps) {
  const { t } = useT();

  function handleFocus() {
    onKeep(row.key);
  }

  const place = {
    ref: measureRef,
    "data-index": index,
    className: "absolute inset-x-0 pb-px",
    style: { top: start },
    onFocus: handleFocus,
  };

  if (row.type === "chat") {
    return (
      <ChatListItem
        chat={row.chat}
        selected={row.chat.id === openId}
        onDeleted={onDeleted}
        row={place}
      />
    );
  }

  return (
    <SidebarMenuItem {...place}>
      {row.type === "heading" ? (
        <SidebarGroupLabel>{t(row.label)}</SidebarGroupLabel>
      ) : (
        <Suspense fallback={<div className="h-8" />}>
          <MoreRow failed={failed} onMore={onMore} />
        </Suspense>
      )}
    </SidebarMenuItem>
  );
}
