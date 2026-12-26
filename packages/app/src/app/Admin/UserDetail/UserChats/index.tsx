import { Link } from "@tanstack/react-router";
import type { UseQueryResult } from "@tanstack/react-query";
import type { ChatSummary } from "@/api/chat/models";
import { Button } from "@duckutils/ui-kit/components/Button";
import { Skeleton } from "@duckutils/ui-kit/components/Skeleton";
import { useT } from "@/i18n";
import { chatTitle, relativeTime } from "@/utilities/chat";
import { messageText } from "@/utilities/message";

interface UserChatsProps {
  /** Reading the list is written to the audit log, so it is only shown after the admin asks. */
  isShown: boolean;
  chats: UseQueryResult<ChatSummary[]>;
  onShow: () => void;
}

/** The chats of the user, behind a button. */
export function UserChats({ isShown, chats, onShow }: UserChatsProps) {
  const { t, language } = useT();

  return (
    <section aria-label={t("admin:user.chats")} className="flex max-w-2xl flex-col gap-2">
      <h2 className="text-title font-semibold">{t("admin:user.chats")}</h2>
      {isShown ? null : (
        <div className="flex flex-col items-start gap-2">
          <p className="text-muted-foreground">{t("admin:user.chatsNote")}</p>
          <Button variant="outline" onClick={onShow}>
            {t("admin:user.showChats")}
          </Button>
        </div>
      )}
      {chats.isPending && isShown ? (
        <Skeleton className="h-16" aria-label={t("chat:list.loading")} />
      ) : null}
      {chats.error ? (
        <p role="alert" className="text-destructive">
          {t("admin:user.chatsFailed")} {messageText(chats.error.message, t)}
        </p>
      ) : null}
      {chats.data?.length === 0 ? (
        <p className="text-muted-foreground">{t("admin:user.noChats")}</p>
      ) : null}
      <ul className="flex flex-col gap-1">
        {chats.data?.map((chat) => (
          <li key={chat.id}>
            <Link
              to="/admin/conversations/$id"
              params={{ id: chat.id }}
              className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 hover:bg-muted"
            >
              <span className="truncate">{chatTitle(chat.title, t)}</span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {relativeTime(chat.updatedAt, t, language)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
