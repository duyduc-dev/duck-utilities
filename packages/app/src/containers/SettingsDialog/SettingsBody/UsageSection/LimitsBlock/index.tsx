import { Button } from "@duckutils/ui-kit/components/Button";
import { Skeleton } from "@duckutils/ui-kit/components/Skeleton";
import { useT } from "@/i18n";
import { useUsageLimits } from "@/queries/usage/limits";
import { messageText } from "@/utilities/message";
import type { Shows } from "@/containers/SettingsDialog/models";
import { LimitResets } from "./LimitResets";
import type { UsageRow } from "./models";
import { YourUsage } from "./YourUsage";

const USAGE_ROWS: UsageRow[] = ["yourUsage", "session", "week"];

interface LimitsBlockProps {
  shows: Shows;
}

/** The token limits and the resets that empty them. */
export function LimitsBlock({ shows }: LimitsBlockProps) {
  const { t } = useT();
  const limits = useUsageLimits();
  const usageShown = USAGE_ROWS.some((name) => shows(`settings:limits.${name}`));
  const resetsShown = shows("settings:limits.resets");

  if (!usageShown && !resetsShown) return null;
  if (limits.isPending) {
    return <Skeleton className="my-4 h-32 w-full" aria-label={t("settings:loading")} />;
  }
  // a failed reading again keeps what is on screen
  if (!limits.data) {
    return (
      <div role="alert" className="flex items-center justify-between gap-2 py-4">
        <span className="text-destructive">{messageText(limits.error?.message ?? "", t)}</span>
        <Button variant="outline" size="sm" onClick={() => void limits.refetch()}>
          {t("common:actions.tryAgain")}
        </Button>
      </div>
    );
  }

  return (
    <>
      {usageShown ? <YourUsage limits={limits.data} updatedAt={limits.dataUpdatedAt} /> : null}
      {resetsShown ? <LimitResets limits={limits.data} updatedAt={limits.dataUpdatedAt} /> : null}
    </>
  );
}
