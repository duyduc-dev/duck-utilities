import { lazy, Suspense, useState } from "react";
import type { LimitReached } from "@/api/usage/models";
import { useHashRoute } from "@/hashRoutes/useHashRoute";
import { useAuthStore } from "@/hooks/useAuthStore";
import { useConfirmReset } from "@/hooks/useConfirmReset";
import { useResetTourStore } from "@/hooks/useResetTourStore";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { useNow } from "@/hooks/useNow";
import { useT } from "@/i18n";
import { scopeOf } from "@/lib/sync/token";
import { useUsageLimits } from "@/queries/usage/limits";
import type { Dismissed, ResetOfferData, UsedReset } from "./models";
import { dismiss, isNews, offersOf, warningsOf } from "./service";
import { WarningCard } from "./WarningCard";

const ResetDone = lazy(() =>
  import("./ResetDone").then((module) => ({ default: module.ResetDone })),
);

const STORAGE_KEY = "duckutils-usage-warning";

interface UsageNoticeProps {
  /** The used-up limit that refused the last message: said until the next one, not to be dismissed. */
  refused: LimitReached | null;
}

/** Above the box: a limit is used up or nearly so, and who can give more. */
export function UsageNotice({ refused }: UsageNoticeProps) {
  const { t } = useT();
  const { open } = useHashRoute();
  const limits = useUsageLimits();
  // a window that ends takes its warning with it
  const now = useNow(30_000);
  const account = useAuthStore((state) => scopeOf(state.tokens?.accessToken) ?? "");
  const [dismissed, setDismissed] = useLocalStorage<Dismissed>(STORAGE_KEY, {});
  const [used, setUsed] = useState<UsedReset | null>(null);

  const impersonating = useAuthStore((state) => !!state.impersonation);
  const confirmReset = useConfirmReset();
  const requestTour = useResetTourStore((state) => state.request);
  const done = used?.account === account ? used : null;
  // the refusal the reset has answered is not repeated
  const answered =
    !!done && done.refused === refused && (done.scope === "all" || done.scope === refused?.scope);
  const active = answered ? null : refused;

  const warnings = warningsOf(limits.data, active, now);
  const offers = offersOf(limits.data, warnings, now, t);
  const shown = !!active || isNews(warnings, dismissed, account);
  function handleUse({ reset, scope }: ResetOfferData) {
    confirmReset(reset, () => setUsed({ account, scope, refused }));
  }

  function handleViewUsage() {
    void open("settings", "usage");
  }

  function handleDismiss() {
    setDismissed(dismiss(warnings, dismissed, account));
  }

  function handleDismissDone() {
    if (done) setUsed({ ...done, account: "" });
  }

  return (
    // there before it has anything to say, so that a screen reader announces what arrives; empty, it takes no room
    <div role="status" className="flex flex-col gap-2 empty:-mb-2">
      {done ? (
        <Suspense fallback={null}>
          <ResetDone scope={done.scope} onDismiss={handleDismissDone} />
        </Suspense>
      ) : null}
      {shown ? (
        <WarningCard
          warnings={warnings}
          offers={offers}
          refused={!!active}
          impersonating={impersonating}
          onUse={handleUse}
          onShowReset={requestTour}
          onViewUsage={handleViewUsage}
          onDismiss={handleDismiss}
        />
      ) : null}
    </div>
  );
}
