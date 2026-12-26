import { useEffect, useState } from "react";
import type { ChatMessage } from "@/api/chat/models";
import type { PanelFile } from "@/app/Chat/models";
import { AssistantMessage } from "./AssistantMessage";
import { isArriving, markPlayed } from "@/utilities/arrivals";
import { cn } from "@duckutils/ui-kit/lib/utils";
import { holdsState } from "../service";
import { UserMessage } from "./UserMessage";

export interface MessageActionsProps {
  busy: boolean;
  onEdit: (messageId: string, text: string) => void;
  onRetry: (assistantMessageId: string) => void;
  onOpenFile: (file: PanelFile) => void;
  artifactId: string | undefined;
  onOpenArtifact: (id: string) => void;
  onAnswer: (text: string) => void;
}

interface MessageRowProps extends MessageActionsProps {
  message: ChatMessage;
  canRetry: boolean;
  answer: string | undefined;
  onWidgetSend?: (text: string) => void;
  /** Asks the list to leave this row mounted when it is scrolled out of view. */
  onKeep: (messageId: string) => void;
}

export function MessageRow({
  message,
  canRetry,
  answer,
  busy,
  onEdit,
  onRetry,
  onOpenFile,
  artifactId,
  onOpenArtifact,
  onAnswer,
  onWidgetSend,
  onKeep,
}: MessageRowProps) {
  const keep = holdsState(message);
  // a message this session just added fades in once; a row mounted again later does not
  const [arriving] = useState(() => isArriving(message.id));
  useEffect(() => markPlayed(message.id), [message.id]);

  function handleUse() {
    // what the user opened or typed in a row is still there when they come back to it
    onKeep(message.id);
  }

  useEffect(() => {
    if (keep) onKeep(message.id);
  }, [keep, message.id, onKeep]);

  return (
    <div
      className={cn(
        "mx-auto flow-root w-full max-w-[720px]",
        arriving &&
          "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1.5 motion-safe:duration-[240ms] motion-safe:[animation-timing-function:var(--ease-calm)]",
      )}
      onPointerDownCapture={handleUse}
      onKeyDownCapture={handleUse}
    >
      {message.role === "user" ? (
        <UserMessage message={message} busy={busy} onEdit={onEdit} />
      ) : (
        <AssistantMessage
          message={message}
          canRetry={canRetry}
          onRetry={onRetry}
          onOpenFile={onOpenFile}
          artifactId={artifactId}
          onOpenArtifact={onOpenArtifact}
          answer={answer}
          busy={busy}
          onAnswer={onAnswer}
          onWidgetSend={onWidgetSend}
        />
      )}
    </div>
  );
}
