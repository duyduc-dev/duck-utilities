import type { ReactNode } from "react";
import { EmptyHeading } from "@/app/Chat/components/EmptyState";
import { Button } from "@duckutils/ui-kit/components/Button";
import { Skeleton } from "@duckutils/ui-kit/components/Skeleton";
import { useT } from "@/i18n";
import { messageText, type Message } from "@/utilities/message";

interface ChatBodyProps {
  /** Why the chat cannot be shown, if so. */
  loadError: Message;
  loading: boolean;
  /** No messages yet. */
  empty: boolean;
  onNew: () => void;
  /** The conversation. */
  children: ReactNode;
}

/** Above the box: the conversation, or what stands in its place. */
export function ChatBody({ loadError, loading, empty, onNew, children }: ChatBodyProps) {
  const { t } = useT();
  if (loadError) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <p role="alert">{messageText(loadError, t)}</p>
        <Button onClick={onNew}>{t("chat:newChat")}</Button>
      </div>
    );
  }
  if (loading) {
    return (
      <div className="flex-1 p-6">
        <Skeleton
          className="mx-auto h-32 w-full max-w-[720px] rounded-3xl"
          aria-label={t("chat:loading")}
        />
      </div>
    );
  }
  return empty ? <EmptyHeading /> : children;
}
