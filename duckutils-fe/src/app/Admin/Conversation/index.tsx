import { Link } from "@tanstack/react-router";
import { Skeleton } from "@/components/Skeleton";
import { Markdown } from "@/containers/Markdown";
import { useAdminChat } from "@/queries/admin/conversation";
import { useT } from "@/i18n";
import { messageText } from "@/utilities/message";
import { chatTitle } from "@/utilities/chat";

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
        <h1 className="text-2xl font-bold tracking-tight">{chatTitle(data.title, t)}</h1>
      </div>

      {data.messages.length === 0 ? (
        <p className="text-muted-foreground">{t("admin:conversation.empty")}</p>
      ) : null}
      <ol className="flex flex-col gap-4">
        {data.messages.map((message) => (
          <li
            key={message.id}
            className={
              message.role === "user"
                ? "ml-auto max-w-[85%] rounded-2xl bg-muted px-4 py-2"
                : "flex flex-col gap-2"
            }
          >
            <span className="text-xs text-muted-foreground">
              {message.role === "user" ? t("admin:users.user") : t("admin:conversation.assistant")}
              {message.status === "failed" ? ` · ${t("chat:thinking.failed")}` : ""}
            </span>
            <Markdown>{message.content}</Markdown>
            {message.attachments.length > 0 ? (
              <ul className="flex flex-wrap gap-1.5">
                {message.attachments.map((attachment) => (
                  <li key={attachment.id} className="rounded-lg border px-2 py-1 text-xs">
                    {attachment.fileName}
                  </li>
                ))}
              </ul>
            ) : null}
            {message.question ? (
              <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
                {message.question.options.map((option) => (
                  <li key={option}>○ {option}</li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  );
}
