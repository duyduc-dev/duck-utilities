import { Button } from "@/components/Button";
import { Skeleton } from "@/components/Skeleton";
import { useT } from "@/i18n";
import { useUsageLimits } from "@/queries/usage/limits";
import { messageText } from "@/utilities/message";
import type { Shows } from "../../models";
import { LimitResets } from "./LimitResets";
import { YourUsage } from "./YourUsage";

/** The token limits and the resets that empty them. */
export function LimitsBlock({ shows }: { shows: Shows }) {
  const { t } = useT();
  const limits = useUsageLimits();
  const usageShown = (["yourUsage", "session", "week"] as const).some((name) =>
    shows(`settings:limits.${name}`),
  );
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
      {resetsShown ? <LimitResets resets={limits.data.resets} /> : null}
    </>
  );
}
