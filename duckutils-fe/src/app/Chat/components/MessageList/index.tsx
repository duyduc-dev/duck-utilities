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
  artifactId: string | undefined;
  onOpenArtifact: (id: string) => void;
  onAnswer: (text: string) => void;
  onWidgetSend: (text: string) => void;
}

const NEAR_BOTTOM_PX = 160;

export function MessageList({
  messages,
  busy,
  onEdit,
  onRetry,
  onOpenFile,
  artifactId,
  onOpenArtifact,
  onAnswer,
  onWidgetSend,
}: MessageListProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const openedChat = useRef<string | undefined>(undefined);
  const firstId = messages[0]?.id;
  const last = messages.at(-1);
  const latestReply = messages.findLastIndex((message) => message.role === "assistant");

  // Open at the latest message; follow new replies unless the reader has scrolled up.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const newlyOpened = openedChat.current !== firstId;
    openedChat.current = firstId;
    if (
      newlyOpened ||
      el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX ||
      last?.role === "user"
    ) {
      el.scrollTo({ top: el.scrollHeight });
    }
  }, [firstId, messages.length, last?.content, last?.role, last?.toolCalls]);

  return (
    <div ref={scroller} className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pt-6 pb-2">
      <div
        role="log"
        aria-label="Conversation"
        aria-live="polite"
        className="mx-auto mt-auto flex w-full max-w-3xl flex-col gap-6 text-[13px]"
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
              artifactId={artifactId}
              onOpenArtifact={onOpenArtifact}
              answer={messages[index + 1]?.content}
              busy={busy}
              onAnswer={onAnswer}
              onWidgetSend={index === latestReply && !busy ? onWidgetSend : undefined}
            />
          ),
        )}
      </div>
    </div>
  );
}
