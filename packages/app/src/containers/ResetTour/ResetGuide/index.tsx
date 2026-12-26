import { useEffect, useEffectEvent, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { UsageLimits, UsageReset } from "@/api/usage/models";
import { useSidebar } from "@duckutils/ui-kit/components/Sidebar";
import { useHashRoute } from "@/hooks/useHashRoute";
import { useResetTourStore } from "@/hooks/useResetTourStore";
import { useT } from "@/i18n";
import type { EndTour } from "@/lib/tour/models";
import { buildTourTexts, loadTourRunner } from "@/lib/tour/service";
import { buildResetSteps, canStart, hasNewReset, markShown } from "../service";

/** How often it is looked whether the tour can start; nothing is asked of the server. */
const CHECK_MS = 1500;

interface ResetGuideProps {
  account: string;
  limits: UsageLimits;
  /** At least one. */
  resets: UsageReset[];
}

/** Starts the tour to the resets: by itself once for each new one, or when asked for. Draws nothing. */
export default function ResetGuide({ account, limits, resets }: ResetGuideProps) {
  const { t, language } = useT();
  const queryClient = useQueryClient();
  const { isMobile, setOpenMobile } = useSidebar();
  const { open } = useHashRoute();
  const requested = useResetTourStore((state) => state.requested);
  const clearRequest = useResetTourStore((state) => state.clear);
  const running = useRef(false);
  const end = useRef<EndTour | null>(null);
  const alive = useRef(true);

  async function start() {
    running.current = true;
    const { runTour } = await loadTourRunner();
    if (!alive.current) return;
    const steps = buildResetSteps({
      resets,
      limits,
      narrow: isMobile,
      t,
      language,
      openSidebar: () => setOpenMobile(true),
      openSettings: () => {
        // on a phone the sidebar's sheet would lie over the settings
        setOpenMobile(false);
        void open("settings", "usage");
      },
    });
    end.current = runTour(steps, buildTourTexts(t), () => {
      running.current = false;
      end.current = null;
    });
    if (end.current) markShown(account, resets);
    else running.current = false;
  }

  const check = useEffectEvent(() => {
    if (running.current) return;
    const byItself = !requested;
    if (byItself && !hasNewReset(account, resets)) return;
    if (!canStart(queryClient, isMobile, byItself)) return;
    clearRequest();
    void start().catch(() => (running.current = false));
  });

  useEffect(() => {
    alive.current = true;
    const timer = window.setInterval(check, CHECK_MS);
    return () => {
      alive.current = false;
      window.clearInterval(timer);
      end.current?.();
    };
  }, []);

  // asked for: no wait for the next look
  useEffect(() => {
    if (requested) check();
  }, [requested]);

  return null;
}
