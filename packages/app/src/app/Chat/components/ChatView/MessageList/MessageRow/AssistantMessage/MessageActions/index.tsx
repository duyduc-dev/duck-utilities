import { ArrowClockwiseIcon, CheckIcon, CopyIcon } from "@phosphor-icons/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import { useCopy } from "@/hooks/useCopy";
import { useT } from "@/i18n";
import { MessageTime } from "@/app/Chat/components/ChatView/MessageList/MessageTime";
import { TokenUsage } from "./TokenUsage";

interface MessageActionsProps {
  content: string;
  canRetry: boolean;
  onRetry: () => void;
  createdAt: string;
  completedAt?: string | null;
  /** Absent for a reply that was not counted. */
  inputTokens?: number | null;
  outputTokens?: number | null;
}

export function MessageActions({
  content,
  canRetry,
  onRetry,
  createdAt,
  completedAt,
  inputTokens,
  outputTokens,
}: MessageActionsProps) {
  const { t } = useT();
  const { copied, copy } = useCopy();

  function handleCopy() {
    copy(content);
  }

  return (
    <div className="-ml-2 flex flex-wrap items-center gap-1">
      <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={handleCopy}>
        {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
        {copied ? t("common:actions.copied") : t("common:actions.copy")}
      </Button>
      {canRetry ? (
        <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={onRetry}>
          <ArrowClockwiseIcon aria-hidden />
          {t("common:actions.retry")}
        </Button>
      ) : null}
      {inputTokens != null && outputTokens != null ? (
        <TokenUsage inputTokens={inputTokens} outputTokens={outputTokens} />
      ) : null}
      <MessageTime createdAt={createdAt} completedAt={completedAt} />
    </div>
  );
}
