import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import { TooltipProvider } from "@/components/Tooltip";
import { queryClient } from "@/lib/queryClient";
import { useAuthStore } from "@/hooks/useAuthStore";
import { useBrowserCaptures } from "@/hooks/useBrowserCaptures";
import { clearCards } from "@/lib/browser/cardStore";
import { routeTree } from "@/routeTree.gen";
import { i18nReady } from "@/i18n";
import { USER_FLAGS_KEY } from "@/queries/featureFlags";
import { resetFeatureFlags } from "@/utilities/featureFlags";
import "@/styles/globals.css";

const router = createRouter({ routeTree });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

// A session starts or ends: login, logout, failed refresh, or the same in another tab.
useAuthStore.subscribe((state, previous) => {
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
});

// rendered once the texts are loaded, so no key is ever on screen
void i18nReady.then(() => {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <RouterProvider router={router} />
        </TooltipProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
});
