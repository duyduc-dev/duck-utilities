import { ArrowClockwiseIcon, CheckIcon, CopyIcon } from "@phosphor-icons/react";
import type { ChatMessage } from "@/api/chat/models";
import type { PanelFile } from "@/app/Chat/models";
import { Markdown } from "@/app/Chat/components/Markdown";
import { Button } from "@/components/Button";
import { useCopy } from "@/hooks/useCopy";
import { isWriting } from "@/utilities/chat";

interface AssistantMessageProps {
  message: ChatMessage;
  canRetry: boolean;
  onRetry: (assistantMessageId: string) => void;
  onOpenFile: (file: PanelFile) => void;
}

const NOTES: Partial<Record<ChatMessage["status"], string>> = {
  stopped: "Stopped.",
  failed: "This reply failed.",
};

export function AssistantMessage({
  message,
  canRetry,
  onRetry,
  onOpenFile,
}: AssistantMessageProps) {
  const { copied, copy } = useCopy();
  const streaming = isWriting(message);
  const note = NOTES[message.status];

  return (
    <div className="flex items-start gap-3">
      <div
        aria-hidden
        className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary font-bold text-primary-foreground"
      >
        D
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        {message.content ? <Markdown onOpenFile={onOpenFile}>{message.content}</Markdown> : null}
        {streaming ? (
          <span
            aria-label="Writing"
            className="inline-block h-3.5 w-1.5 animate-pulse bg-foreground"
          />
        ) : null}
        {note ? <p className="text-muted-foreground">{note}</p> : null}
        {streaming ? null : (
          <div className="-ml-2 flex flex-wrap gap-1">
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground"
              onClick={() => copy(message.content)}
            >
              {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
              {copied ? "Copied" : "Copy"}
            </Button>
            {canRetry ? (
              <Button
                variant="ghost"
                size="sm"
                className="text-muted-foreground"
                onClick={() => onRetry(message.id)}
              >
                <ArrowClockwiseIcon aria-hidden />
                Retry
              </Button>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
