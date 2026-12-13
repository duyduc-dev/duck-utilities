import { useState } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { MagnifyingGlassIcon, PlusIcon } from "@phosphor-icons/react";
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/Sidebar";
import { Skeleton } from "@/components/Skeleton";
import { ChatListItem } from "@/containers/ChatList/ChatListItem";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useChats } from "@/queries/chat/list";
import { groupChats } from "@/utilities/chat";
import { sayError } from "@/utilities/errorText";
import { useT } from "@/i18n";
import { messageText } from "@/utilities/message";
import { ModalId } from "@/containers/ModalRoot/models";
import { selectOpenModal } from "@/containers/ModalRoot/selectors";
import { useModalStore } from "@/containers/ModalRoot/useModalStore";

/** The chats of the signed-in user, searchable and grouped by day. Hidden when the sidebar is icons only. */
export function ChatList() {
  const { t } = useT();
  const [query, setQuery] = useState("");
  const search = useDebouncedValue(query.trim(), 300);
  const { data: chats, error, isPending } = useChats(search);
  const openId = useSearch({ strict: false, select: (s) => (s as { id?: string }).id });
  const navigate = useNavigate();
  const openModal = useModalStore(selectOpenModal);

  const sections = chats ? groupChats(chats) : [];

  const handleDeleted = (id: string) => {
    if (id === openId) void navigate({ to: "/chat", search: {} });
  };

  return (
    <SidebarGroup className="min-h-0 flex-1 group-data-[collapsible=icon]:hidden">
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton render={<Link to="/chat" search={{}} />}>
            <PlusIcon />
            <span>{t("chat:newChat")}</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
      <label className="mt-2 flex h-8 items-center gap-2 rounded-lg border bg-background px-2">
        <MagnifyingGlassIcon aria-hidden className="size-3.5 shrink-0" />
        <input
          type="search"
          aria-label={t("chat:list.search")}
          placeholder={t("chat:list.search")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="min-w-0 flex-1 bg-transparent text-xs outline-none"
        />
      </label>
      {/* out to the sidebar's edge, where the scrollbar takes the room of the padding; above the resize rail */}
      <div className="relative z-30 -mr-2 mt-1 min-h-0 flex-1 overflow-y-auto scroll-quiet">
        {isPending ? (
          <Skeleton className="mt-2 h-16 w-full" aria-label={t("chat:list.loading")} />
        ) : null}
        {error ? (
          <p role="alert" className="px-2 py-3 text-destructive">
            {messageText(sayError(error), t)}
          </p>
        ) : null}
        {chats?.length === 0 ? (
          <p className="mt-2 rounded-xl border border-dashed px-3 py-6 text-center text-muted-foreground">
            {search ? t("chat:list.noMatch") : t("chat:list.empty")}
            {search ? null : (
              <button
                type="button"
                onClick={() => openModal(ModalId.IMPORT_CHATS, {})}
                className="mt-2 block w-full font-medium text-foreground underline underline-offset-4"
              >
                {t("chat:import.open")}
              </button>
            )}
          </p>
        ) : null}
        {sections.map((section) => (
          <div key={section.label}>
            <SidebarGroupLabel>{t(section.label)}</SidebarGroupLabel>
            <SidebarMenu>
              {section.chats.map((chat) => (
                <ChatListItem
                  key={chat.id}
                  chat={chat}
                  selected={chat.id === openId}
                  onDeleted={handleDeleted}
                />
              ))}
            </SidebarMenu>
          </div>
        ))}
      </div>
    </SidebarGroup>
  );
}
