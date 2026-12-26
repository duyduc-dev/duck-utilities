import { lazy, Suspense, useState, type ComponentProps, type KeyboardEvent } from "react";
import { Link } from "@tanstack/react-router";
import type { ChatSummary } from "@/api/chat/models";
import { SidebarMenuButton, SidebarMenuItem } from "@duckutils/ui-kit/components/Sidebar";
import { useDeleteChat } from "@/queries/chat/remove";
import { useRenameChat } from "@/queries/chat/rename";
import { useT } from "@/i18n";
import { chatTitle } from "@/utilities/chat";
import { ChatOptionsMenu } from "./ChatOptionsMenu";

const ChatDeleteConfirm = lazy(() =>
  import("./ChatDeleteConfirm").then((module) => ({ default: module.ChatDeleteConfirm })),
);
const ChatRenameInput = lazy(() =>
  import("./ChatRenameInput").then((module) => ({ default: module.ChatRenameInput })),
);

interface ChatListItemProps {
  chat: ChatSummary;
  selected: boolean;
  onDeleted: (id: string) => void;
  /** Where the list puts the row. */
  row: ComponentProps<"li">;
}

type Mode = "view" | "rename" | "confirm";

export function ChatListItem({ chat, selected, onDeleted, row }: ChatListItemProps) {
  const { t } = useT();
  const [mode, setMode] = useState<Mode>("view");
  const [title, setTitle] = useState(chat.title);
  const rename = useRenameChat();
  const remove = useDeleteChat();
  const name = chatTitle(chat.title, t);

  function handleStartRename() {
    setTitle(chat.title);
    setMode("rename");
  }

  function handleSaveRename() {
    const next = title.trim();
    setMode("view");
    if (next && next !== chat.title) rename.mutate({ id: chat.id, title: next });
  }

  function handleKey(event: KeyboardEvent) {
    if (event.key === "Enter") handleSaveRename();
    if (event.key === "Escape") setMode("view");
  }

  function handleAskDelete() {
    setMode("confirm");
  }

  function handleCancelDelete() {
    setMode("view");
  }

  function handleDelete() {
    remove.mutate(chat.id, {
      onSuccess: () => onDeleted(chat.id),
      onSettled: () => setMode("view"),
    });
  }

  if (mode === "rename") {
    return (
      <SidebarMenuItem {...row}>
        <Suspense fallback={<div className="h-8" />}>
          <ChatRenameInput
            value={title}
            onChange={setTitle}
            onKeyDown={handleKey}
            onBlur={handleSaveRename}
          />
        </Suspense>
      </SidebarMenuItem>
    );
  }

  if (mode === "confirm") {
    return (
      <SidebarMenuItem {...row}>
        <Suspense fallback={<div className="h-8" />}>
          <ChatDeleteConfirm
            name={name}
            pending={remove.isPending}
            onDelete={handleDelete}
            onCancel={handleCancelDelete}
          />
        </Suspense>
      </SidebarMenuItem>
    );
  }

  return (
    <SidebarMenuItem {...row}>
      <SidebarMenuButton
        isActive={selected}
        aria-current={selected ? "page" : undefined}
        render={<Link to="/chat" search={{ id: chat.id }} />}
      >
        <span className="truncate">{name}</span>
      </SidebarMenuButton>
      <ChatOptionsMenu name={name} onRename={handleStartRename} onDelete={handleAskDelete} />
    </SidebarMenuItem>
  );
}
