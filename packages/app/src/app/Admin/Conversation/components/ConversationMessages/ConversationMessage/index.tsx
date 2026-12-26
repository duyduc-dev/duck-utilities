import type { ChatMessage } from "@/api/chat/models";
import { Markdown } from "@/containers/Markdown";
import { useT } from "@/i18n";

interface ConversationMessageProps {
  message: ChatMessage;
}

export function ConversationMessage({ message }: ConversationMessageProps) {
  const { t } = useT();

  return (
    <li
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
  );
}
