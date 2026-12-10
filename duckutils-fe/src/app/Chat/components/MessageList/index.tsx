import { useEffect, useRef } from "react";
import type { ChatMessage } from "@/api/chat/models";
import type { PanelFile } from "@/app/Chat/models";
import { AssistantMessage } from "./AssistantMessage";
import { UserMessage } from "./UserMessage";

interface MessageListProps {
  messages: ChatMessage[];
  busy: boolean;
  onEdit: (messageId: string, text: string) => void;
  onRetry: (assistantMessageId: string) => void;
  onOpenFile: (file: PanelFile) => void;
}

const NEAR_BOTTOM_PX = 160;

export function MessageList({ messages, busy, onEdit, onRetry, onOpenFile }: MessageListProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const last = messages.at(-1);

  // Follow the reply while it grows, unless the reader has scrolled up.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (
      el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX ||
      last?.role === "user"
    ) {
      el.scrollTo({ top: el.scrollHeight });
    }
  }, [messages.length, last?.content, last?.role]);

  return (
    <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-4 py-6">
      <div
        role="log"
        aria-label="Conversation"
        aria-live="polite"
        className="mx-auto flex max-w-3xl flex-col gap-6"
      >
        {messages.map((message, index) =>
          message.role === "user" ? (
            <UserMessage key={message.id} message={message} busy={busy} onEdit={onEdit} />
          ) : (
            <AssistantMessage
              key={message.id}
              message={message}
              canRetry={!busy && index === messages.length - 1}
              onRetry={onRetry}
              onOpenFile={onOpenFile}
            />
          ),
        )}
      </div>
    </div>
  );
}
