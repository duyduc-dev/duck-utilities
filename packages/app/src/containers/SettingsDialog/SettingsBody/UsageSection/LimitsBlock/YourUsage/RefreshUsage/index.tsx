import dayjs from "@/lib/dayjs";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { ArrowsClockwiseIcon } from "@phosphor-icons/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@duckutils/ui-kit/components/Tooltip";
import { useT } from "@/i18n";
import { USAGE_KEY } from "@/queries/usage/service";
import { formatMoment } from "@/utilities/usageLimit";

interface RefreshUsageProps {
  updatedAt: number;
}

/** When the usage was last read, and a way to read it again: the limits and the counts. */
export function RefreshUsage({ updatedAt }: RefreshUsageProps) {
  const { t, language } = useT();
  const queryClient = useQueryClient();
  const fetching = useIsFetching({ queryKey: USAGE_KEY }) > 0;
  const label = t("settings:limits.refresh");

  return (
    <div className="flex items-center gap-1.5">
      <Tooltip>
        <TooltipTrigger
          // on the button itself: the trigger takes its own `disabled` to mean the tooltip
          render={<Button variant="ghost" size="icon-sm" disabled={fetching} />}
          aria-label={label}
          onClick={() => void queryClient.refetchQueries({ queryKey: USAGE_KEY })}
        >
          <ArrowsClockwiseIcon aria-hidden className={fetching ? "animate-spin" : ""} />
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
      <span className="text-muted-foreground">
        {t("settings:limits.updated", {
          time: formatMoment(dayjs(updatedAt).toISOString(), language),
        })}
      </span>
    </div>
  );
}
