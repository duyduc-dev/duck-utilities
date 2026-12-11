import { ArrowClockwiseIcon, CheckIcon, CopyIcon } from "@phosphor-icons/react";
import { Button } from "@/components/Button";
import { useCopy } from "@/hooks/useCopy";

interface MessageActionsProps {
  content: string;
  canRetry: boolean;
  onRetry: () => void;
}

export function MessageActions({ content, canRetry, onRetry }: MessageActionsProps) {
  const { copied, copy } = useCopy();

  function handleCopy() {
    copy(content);
  }

  return (
    <div className="-ml-2 flex flex-wrap gap-1">
      <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={handleCopy}>
        {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
        {copied ? "Copied" : "Copy"}
      </Button>
      {canRetry ? (
        <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={onRetry}>
          <ArrowClockwiseIcon aria-hidden />
          Retry
        </Button>
      ) : null}
    </div>
  );
}
