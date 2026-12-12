import { Link } from "@tanstack/react-router";
import { Skeleton } from "@/components/Skeleton";
import { Markdown } from "@/containers/Markdown";
import { useAdminChat } from "@/queries/admin/conversation";

/** A user's chat, read only. Opening it is written to the audit log. */
export function ConversationPage({ id }: { id: string }) {
  const { data, error, isPending } = useAdminChat(id);

  if (isPending) return <Skeleton className="m-6 h-48" aria-label="Loading chat" />;
  if (error || !data) {
    return (
      <p role="alert" className="p-6 text-destructive">
        Could not load this chat. {error?.message}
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
          This read is in the audit log →
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">{data.title}</h1>
      </div>

      {data.messages.length === 0 ? <p className="text-muted-foreground">No messages.</p> : null}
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
              {message.role === "user" ? "User" : "Assistant"}
              {message.status === "failed" ? " · failed" : ""}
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
