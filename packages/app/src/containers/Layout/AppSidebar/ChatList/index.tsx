import { useRef, useState } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { PlusIcon } from "@phosphor-icons/react";
import {
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@duckutils/ui-kit/components/Sidebar";
import { Skeleton } from "@duckutils/ui-kit/components/Skeleton";
import { Button } from "@duckutils/ui-kit/components/Button";
import { ChatEmpty } from "@/containers/Layout/AppSidebar/ChatList/ChatEmpty";
import { ChatSearch } from "@/containers/Layout/AppSidebar/ChatList/ChatSearch";
import { ChatRows } from "@/containers/Layout/AppSidebar/ChatList/ChatRows";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useChatPages } from "@/queries/chat/pages";
import { sayError } from "@/utilities/errorText";
import { useT } from "@/i18n";
import { messageText } from "@/utilities/message";
import { ModalId } from "@/containers/ModalRoot/models";
import { selectOpenModal } from "@/containers/ModalRoot/selectors";
import { useModalStore } from "@/hooks/useModalStore";

/** The chats of the signed-in user, searchable and grouped by day. Hidden when the sidebar is icons only. */
export function ChatList() {
  const { t } = useT();
  const [query, setQuery] = useState("");
  const search = useDebouncedValue(query.trim(), 300);
  const pages = useChatPages(search);
  const { chats, error, isPending } = pages;
  const scroller = useRef<HTMLDivElement>(null);
  const openId = useSearch({
    strict: false,
    select: (s) => (s as { id?: string }).id,
  });
  const navigate = useNavigate();
  const openModal = useModalStore(selectOpenModal);

  function handleImport() {
    openModal(ModalId.IMPORT_CHATS, {});
  }

  function handleDeleted(id: string) {
    if (id === openId) void navigate({ to: "/chat", search: {} });
  }

  return (
    <SidebarGroup className="min-h-0 flex-1 group-data-[collapsible=icon]:hidden">
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton variant="outline" render={<Link to="/chat" search={{}} />}>
            <PlusIcon />
            <span>{t("chat:newChat")}</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
      <ChatSearch value={query} onChange={setQuery} />
      {/* out to the sidebar's edge, where the scrollbar takes the room of the padding; above the resize rail */}
      <div
        ref={scroller}
        // the list keeps its own place when chats arrive above
        className="relative z-30 -mr-2 mt-1 min-h-0 flex-1 overflow-y-auto scroll-quiet [overflow-anchor:none]"
      >
        {isPending ? (
          <Skeleton className="mt-2 h-16 w-full" aria-label={t("chat:list.loading")} />
        ) : null}
        {error && !chats ? (
          <div role="alert" className="flex flex-col items-start gap-2 px-2 py-3 text-destructive">
            {messageText(sayError(error), t)}
            <Button variant="outline" size="sm" onClick={() => void pages.refetch()}>
              {t("common:actions.tryAgain")}
            </Button>
          </div>
        ) : null}
        {chats?.length === 0 ? <ChatEmpty searching={!!search} onImport={handleImport} /> : null}
        {chats ? (
          <ChatRows
            // another search starts at the top
            key={search}
            chats={chats}
            openId={openId}
            scroller={scroller}
            hasMore={pages.hasNextPage}
            loadingMore={pages.isFetchingNextPage || pages.isPlaceholderData}
            failed={pages.isFetchNextPageError}
            // a page already on its way is not started over
            onMore={() => void pages.fetchNextPage({ cancelRefetch: false })}
            onDeleted={handleDeleted}
          />
        ) : null}
      </div>
    </SidebarGroup>
  );
}
