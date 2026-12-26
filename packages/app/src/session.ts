import { resetFeatureFlags } from "@/utilities/featureFlags";
import { clearCards } from "@/lib/browser/cardStore";
import { useBrowserCaptures } from "@/hooks/useBrowserCaptures";
import type { SessionState } from "@/hooks/useAuthStore";
import { queryClient } from "@/lib/queryClient";
import { USER_FLAGS_KEY } from "@/queries/featureFlags";
import type { createAppRouter } from "./router";

/** A session starts or ends: login, logout, failed refresh, or the same in another tab. */
export function handleSession(
  router: ReturnType<typeof createAppRouter>,
  state: SessionState,
  previous: SessionState,
) {
  // the feature flags are the ones of the user: a login, a logout, or an admin signing in as a user or leaving
  const userChanged =
    Boolean(state.tokens) !== Boolean(previous.tokens) ||
    Boolean(state.impersonation) !== Boolean(previous.impersonation);
  if (userChanged) {
    resetFeatureFlags();
    void queryClient.invalidateQueries({ queryKey: USER_FLAGS_KEY });
  }

  if (Boolean(state.tokens) === Boolean(previous.tokens)) return;
  if (!state.tokens) {
    queryClient.clear();
    // nothing of the user stays in this browser: the browser cards and what is kept of them in memory
    void clearCards();
    useBrowserCaptures.getState().reset();
  }
  void router.invalidate(); // re-runs the route guards
}
