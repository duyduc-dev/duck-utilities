import { Link } from "@tanstack/react-router";
import { Skeleton } from "@duckutils/ui-kit/components/Skeleton";
import { useAdminChat } from "@/queries/admin/conversation";
import { useT } from "@/i18n";
import { messageText } from "@/utilities/message";
import { chatTitle } from "@/utilities/chat";
import { ConversationMessages } from "./components/ConversationMessages";

/** A user's chat, read only. Opening it is written to the audit log. */
export function ConversationPage({ id }: { id: string }) {
  const { t } = useT();
  const { data, error, isPending } = useAdminChat(id);

  if (isPending) return <Skeleton className="m-6 h-48" aria-label={t("chat:loading")} />;
  if (error || !data) {
    return (
      <p role="alert" className="p-6 text-destructive">
        {t("admin:conversation.failed")} {error ? messageText(error.message, t) : null}
      </p>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4 lg:p-6">
      <div className="flex flex-col gap-1">
        <Link
          to="/admin/audit-logs"
          search={{ entityId: id }}
          className="text-muted-foreground hover:underline"
        >
          {t("admin:conversation.audited")} →
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">{chatTitle(data.title, t)}</h1>
      </div>

      {data.messages.length === 0 ? (
        <p className="text-muted-foreground">{t("admin:conversation.empty")}</p>
      ) : null}
      <ConversationMessages messages={data.messages} />
    </div>
  );
}
