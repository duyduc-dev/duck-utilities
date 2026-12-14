import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/Tooltip";
import { useT } from "@/i18n";
import { formatDuration, formatFull, formatShort } from "./service";

interface MessageTimeProps {
  createdAt: string;
  /** When the reply ended; with it, that time is shown and how long the reply took. */
  completedAt?: string | null;
}

/** When a message was sent or finished: short on the line, the full date and time in the tooltip. */
export function MessageTime({ createdAt, completedAt }: MessageTimeProps) {
  const { language } = useT();
  const at = completedAt || createdAt;
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return null;

  const elapsed = completedAt ? date.getTime() - new Date(createdAt).getTime() : NaN;
  const duration = elapsed >= 0 ? formatDuration(elapsed, language) : null;
  const full = formatFull(date, language);

  return (
    <Tooltip>
      <TooltipTrigger
        aria-label={duration ? `${full} · ${duration}` : full}
        className="cursor-default px-2 text-xs whitespace-nowrap text-muted-foreground"
      >
        <time dateTime={at}>{formatShort(date, language)}</time>
        {duration ? ` · ${duration}` : null}
      </TooltipTrigger>
      <TooltipContent>{full}</TooltipContent>
    </Tooltip>
  );
}
