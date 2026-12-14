import { ChatCircleIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import type { ChatSummary } from "@/api/chat/models";
import { useT } from "@/i18n";
import { chatTitle, relativeTime } from "@/utilities/chat";

interface RecentChatListProps {
  chats: ChatSummary[];
}

export function RecentChatList({ chats }: RecentChatListProps) {
  const { t, language } = useT();

  return (
    <ul className="flex flex-col divide-y overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
      {chats.map((chat) => (
        <li key={chat.id}>
          <Link
            to="/chat"
            search={{ id: chat.id }}
            className="flex items-center gap-3 px-3 py-2.5 outline-none hover:bg-muted focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          >
            <ChatCircleIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate">{chatTitle(chat.title, t)}</span>
            <time dateTime={chat.updatedAt} className="shrink-0 text-xs text-muted-foreground">
              {relativeTime(chat.updatedAt, t, language)}
            </time>
          </Link>
        </li>
      ))}
    </ul>
  );
}
