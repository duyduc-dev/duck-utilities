import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import { TooltipProvider } from "@/components/Tooltip";
import { queryClient } from "@/lib/queryClient";
import { useAuthStore } from "@/hooks/useAuthStore";
import { routeTree } from "@/routeTree.gen";
import "@/styles/globals.css";

const router = createRouter({ routeTree });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

// A session starts or ends: login, logout, failed refresh, or the same in another tab.
useAuthStore.subscribe((state, previous) => {
  if (Boolean(state.tokens) === Boolean(previous.tokens)) return;
  if (!state.tokens) queryClient.clear();
  void router.invalidate(); // re-runs the route guards
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <RouterProvider router={router} />
      </TooltipProvider>
    </QueryClientProvider>
  </StrictMode>,
);
