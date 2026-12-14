import { lazy, Suspense } from "react";
import { useAuthStore } from "@/hooks/useAuthStore";
import { scopeOf } from "@/lib/sync/token";
import { useUsageLimits } from "@/queries/usage/limits";
import { usableResets } from "@/utilities/usageLimit";

const ResetGuide = lazy(() => import("./ResetGuide"));

/** Leads a user who holds a reset to it. Nothing for an admin signed in as them, who cannot use it. */
export function ResetTour() {
  const account = useAuthStore((state) => scopeOf(state.tokens?.accessToken) ?? "");
  const impersonating = useAuthStore((state) => !!state.impersonation);
  const limits = useUsageLimits();
  // as of the last reading: an expired reset is left out at the next one
  const resets = usableResets(limits.data, limits.dataUpdatedAt);

  if (!account || impersonating || !limits.data || resets.length === 0) return null;

  return (
    <Suspense fallback={null}>
      <ResetGuide key={account} account={account} limits={limits.data} resets={resets} />
    </Suspense>
  );
}
