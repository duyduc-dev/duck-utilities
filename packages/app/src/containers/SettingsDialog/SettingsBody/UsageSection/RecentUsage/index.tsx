import { Button } from "@duckutils/ui-kit/components/Button";
import { Skeleton } from "@duckutils/ui-kit/components/Skeleton";
import { useT } from "@/i18n";
import { useUsage } from "@/queries/usage";
import { formatSize } from "@/utilities/attachments";
import { messageText } from "@/utilities/message";
import type { Shows } from "@/containers/SettingsDialog/models";
import { SettingRow } from "@/containers/SettingsDialog/SettingRow";
import { UsageCountList } from "./UsageCountList";

const PERIODS = ["today", "week", "month"] as const;
const COUNTS = [
  "settings:usage.chats",
  "settings:usage.messages",
  "settings:usage.documents",
] as const;

/** What was made lately, and the space it takes. */
export function RecentUsage({ shows }: { shows: Shows }) {
  const { t, language } = useT();
  const usage = useUsage();

  if (usage.isPending) {
    return <Skeleton className="my-4 h-40 w-full" aria-label={t("settings:loading")} />;
  }
  if (usage.isError) {
    return (
      <div role="alert" className="flex items-center justify-between gap-2 py-4">
        <span className="text-destructive">{messageText(usage.error.message, t)}</span>
        <Button variant="outline" size="sm" onClick={() => void usage.refetch()}>
          {t("common:actions.tryAgain")}
        </Button>
      </div>
    );
  }

  // a search for one of the counted things keeps the periods, which show it
  const counted = COUNTS.some(shows);

  return (
    <>
      {PERIODS.map((period) =>
        counted || shows(`settings:usage.${period}`) ? (
          <SettingRow
            key={period}
            label={t(`settings:usage.${period}`)}
            hint={t(`settings:usage.${period}Hint`)}
          >
            <UsageCountList counts={usage.data[period]} />
          </SettingRow>
        ) : null,
      )}
      {shows("settings:usage.storage") ? (
        <SettingRow label={t("settings:usage.storage")} hint={t("settings:usage.storageHint")}>
          <span className="text-sm font-semibold">
            {formatSize(usage.data.storageBytes, language)}
          </span>
        </SettingRow>
      ) : null}
    </>
  );
}
