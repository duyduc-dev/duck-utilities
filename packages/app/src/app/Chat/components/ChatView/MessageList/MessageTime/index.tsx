import dayjs from "@/lib/dayjs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@duckutils/ui-kit/components/Tooltip";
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
  const date = dayjs(at);
  if (!date.isValid()) return null;

  const elapsed = completedAt ? date.diff(createdAt) : NaN;
  const duration = elapsed >= 0 ? formatDuration(elapsed, language) : null;
  const full = formatFull(at, language);

  return (
    <Tooltip>
      <TooltipTrigger
        aria-label={duration ? `${full} · ${duration}` : full}
        className="cursor-default px-2 text-xs whitespace-nowrap text-muted-foreground"
      >
        <time dateTime={at}>{formatShort(at, language)}</time>
        {duration ? ` · ${duration}` : null}
      </TooltipTrigger>
      <TooltipContent>{full}</TooltipContent>
    </Tooltip>
  );
}
