import { StrictMode, Suspense, use, useEffect, useState } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, type AnyRoute } from "@tanstack/react-router";
import { TooltipProvider } from "@duckutils/ui-kit/components/Tooltip";
import type { Platform } from "@duckutils/platform/models";
import { PlatformProvider } from "@duckutils/platform/react";
import { setPlatform } from "@duckutils/platform/registry";
import { TitlebarDragRegion } from "@/containers/TitlebarDragRegion";
import { UiLabels } from "@/containers/UiLabels";
import { startAuthStore, useAuthStore } from "@/hooks/useAuthStore";
import { i18nReady } from "@/i18n";
import { queryClient } from "@/lib/queryClient";
import { createAppRouter } from "./router";
import { handleSession } from "./session";

interface AppProps {
  platform: Platform;
  /** Routes of the app that renders this one, added to the routes of the app. */
  extraRoutes?: AnyRoute[];
}

interface Runtime {
  router: ReturnType<typeof createAppRouter>;
  /** The texts are loaded and the saved session is read. */
  ready: Promise<void>;
}

function startRuntime(platform: Platform, extraRoutes?: AnyRoute[]): Runtime {
  // before anything of the app runs
  setPlatform(platform);
  document.documentElement.style.setProperty(
    "--titlebar-inset",
    `${platform.titlebarInset ?? 0}px`,
  );
  const router = createAppRouter(extraRoutes);
  // rendered once the texts are loaded, so no key is ever on screen, and the session is read, so a
  // route guard never sees it as missing
  const ready = Promise.all([i18nReady, startAuthStore()]).then(() => undefined);
  return { router, ready };
}

interface AppBodyProps {
  runtime: Runtime;
}

function AppBody({ runtime }: AppBodyProps) {
  use(runtime.ready);

  useEffect(
    () =>
      useAuthStore.subscribe((state, previous) => handleSession(runtime.router, state, previous)),
    [runtime],
  );

  return (
    <QueryClientProvider client={queryClient}>
      <UiLabels>
        <TooltipProvider>
          <TitlebarDragRegion />
          <RouterProvider router={runtime.router} />
        </TooltipProvider>
      </UiLabels>
    </QueryClientProvider>
  );
}

/** The whole DuckAI app. What differs between the web and the desktop is the platform it is given. */
export function App({ platform, extraRoutes }: AppProps) {
  const [runtime] = useState(() => startRuntime(platform, extraRoutes));

  return (
    <StrictMode>
      <PlatformProvider platform={platform}>
        <Suspense fallback={null}>
          <AppBody runtime={runtime} />
        </Suspense>
      </PlatformProvider>
    </StrictMode>
  );
}
