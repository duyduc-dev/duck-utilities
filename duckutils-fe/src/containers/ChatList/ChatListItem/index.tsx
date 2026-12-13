import { useState, type KeyboardEvent } from "react";
import { Link } from "@tanstack/react-router";
import { DotsThreeIcon, PencilSimpleIcon, TrashIcon } from "@phosphor-icons/react";
import type { ChatSummary } from "@/api/chat/models";
import { Button } from "@/components/Button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/DropdownMenu";
import { SidebarMenuAction, SidebarMenuButton, SidebarMenuItem } from "@/components/Sidebar";
import { useDeleteChat } from "@/queries/chat/remove";
import { useRenameChat } from "@/queries/chat/rename";
import { useT } from "@/i18n";
import { chatTitle } from "@/utilities/chat";

interface ChatListItemProps {
  chat: ChatSummary;
  selected: boolean;
  onDeleted: (id: string) => void;
}

type Mode = "view" | "rename" | "confirm";

export function ChatListItem({ chat, selected, onDeleted }: ChatListItemProps) {
  const { t } = useT();
  const [mode, setMode] = useState<Mode>("view");
  const [title, setTitle] = useState(chat.title);
  const rename = useRenameChat();
  const remove = useDeleteChat();
  const name = chatTitle(chat.title, t);

  const startRename = () => {
    setTitle(chat.title);
    setMode("rename");
  };

  const saveRename = () => {
    const next = title.trim();
    setMode("view");
    if (next && next !== chat.title) rename.mutate({ id: chat.id, title: next });
  };

  const handleKey = (event: KeyboardEvent) => {
    if (event.key === "Enter") saveRename();
    if (event.key === "Escape") setMode("view");
  };

  const handleDelete = () =>
    remove.mutate(chat.id, {
      onSuccess: () => onDeleted(chat.id),
      onSettled: () => setMode("view"),
    });

  if (mode === "rename") {
    return (
      <SidebarMenuItem>
        <input
          aria-label={t("chat:list.title")}
          autoFocus
          value={title}
          maxLength={200}
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={handleKey}
          onBlur={saveRename}
          className="h-8 w-full rounded-lg border bg-background px-2 text-xs outline-none focus-visible:ring-1 focus-visible:ring-ring"
        />
      </SidebarMenuItem>
    );
  }

  if (mode === "confirm") {
    return (
      <SidebarMenuItem>
        <div
          role="alertdialog"
          aria-label={t("chat:list.deleteNamed", { title: name })}
          className="flex items-center gap-1 px-2 py-1"
        >
          <span className="min-w-0 flex-1 truncate">{t("chat:list.confirmDelete")}</span>
          <Button
            variant="destructive"
            size="xs"
            disabled={remove.isPending}
            onClick={handleDelete}
          >
            {t("common:actions.delete")}
          </Button>
          <Button variant="outline" size="xs" onClick={() => setMode("view")}>
            {t("common:actions.cancel")}
          </Button>
        </div>
      </SidebarMenuItem>
    );
  }

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={selected}
        aria-current={selected ? "page" : undefined}
        render={<Link to="/chat" search={{ id: chat.id }} />}
      >
        <span className="truncate">{name}</span>
      </SidebarMenuButton>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <SidebarMenuAction showOnHover aria-label={t("chat:list.options", { title: name })}>
              <DotsThreeIcon />
            </SidebarMenuAction>
          }
        />
        <DropdownMenuContent side="right" align="start">
          <DropdownMenuItem onClick={startRename}>
            <PencilSimpleIcon />
            {t("common:actions.rename")}
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={() => setMode("confirm")}>
            <TrashIcon />
            {t("common:actions.delete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </SidebarMenuItem>
  );
}
