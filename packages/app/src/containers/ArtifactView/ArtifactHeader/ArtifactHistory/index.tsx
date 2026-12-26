import { lazy, Suspense } from "react";
import { ClockCounterClockwiseIcon } from "@phosphor-icons/react";
import type { Artifact } from "@/api/artifacts/models";
import { Button } from "@duckutils/ui-kit/components/Button";
import { Skeleton } from "@duckutils/ui-kit/components/Skeleton";
import { Popover, PopoverContent, PopoverTrigger } from "@duckutils/ui-kit/components/Popover";
import { useT } from "@/i18n";

const VersionList = lazy(() =>
  import("./VersionList").then((module) => ({ default: module.VersionList })),
);

interface ArtifactHistoryProps {
  artifact: Artifact;
  /** The document went back to an earlier version: an open editor starts again from it. */
  onRestored: () => void;
}

/** "History": who wrote each kept version, with the chat the assistant's came from, and Restore. */
export function ArtifactHistory({ artifact, onRestored }: ArtifactHistoryProps) {
  const { t } = useT();
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button variant="ghost" size="sm" data-tour="history">
            <ClockCounterClockwiseIcon aria-hidden />
            <span className="@max-2xl:sr-only">{t("jobs:history.title")}</span>
          </Button>
        }
      />
      <PopoverContent align="end" className="flex w-80 flex-col p-1">
        <Suspense
          fallback={<Skeleton className="m-1 h-16" aria-label={t("jobs:history.loading")} />}
        >
          <VersionList artifact={artifact} onRestored={onRestored} />
        </Suspense>
      </PopoverContent>
    </Popover>
  );
}
