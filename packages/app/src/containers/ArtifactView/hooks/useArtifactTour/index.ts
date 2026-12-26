import { useEffect, useEffectEvent, useRef } from "react";
import { useAuthStore } from "@/hooks/useAuthStore";
import { useT } from "@/i18n";
import { scopeOf } from "@/lib/sync/token";
import type { ArtifactTourOptions, TourKind } from "./models";
import { buildTourTexts, isDialogOpen, isTourRunning, loadTourRunner } from "@/lib/tour/service";
import { hasSeen, markSeen, stepsOf } from "./service";

/** How often a tour that cannot start yet (still loading, a dialog open) is tried again. */
const WAIT_MS = 500;
/** The ribbon's slide and the editor's first commands, before they are pointed at. */
const SETTLE_MS = 300;

/**
 * The guided tour of the document view: by itself the first time a document is opened, and the first time
 * Editing is; again on request. It changes neither mode nor document; while it shows the editing tools it
 * holds the ribbon open, and puts it back after. Returns what starts it on request.
 */
export function useArtifactTour({
  root,
  ready,
  mode,
  setupShown,
  setSetupShown,
}: ArtifactTourOptions) {
  const { t } = useT();
  const account = useAuthStore((state) => scopeOf(state.tokens?.accessToken) ?? "");
  // takes down the tour on screen, or the one being prepared
  const stop = useRef<(() => void) | null>(null);

  function start(kind: TourKind) {
    stop.current?.();
    let cancelled = false;
    let timer: number | undefined;
    let end: (() => void) | undefined;
    const withTools = mode === "editing";
    const before = setupShown;
    const restore = () => {
      if (withTools) setSetupShown(before);
    };
    stop.current = () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (end) end();
      else restore();
      stop.current = null;
    };

    async function show() {
      const { runTour } = await loadTourRunner();
      const element = root.current;
      if (cancelled || !element) return;
      // the ribbon's commands are loaded when it is first shown; another tour is waited out
      if (isTourRunning() || (withTools && !element.querySelector('[data-tour="groupInsert"]'))) {
        timer = window.setTimeout(() => void show().catch(restore), WAIT_MS);
        return;
      }
      const steps = stepsOf(element, kind, mode, t);
      if (steps.length === 0) return restore();
      if (kind !== "replay") markSeen(account, kind);
      // replaying in Editing shows all there is
      if (kind === "replay" && withTools) markSeen(account, "editing");
      end = runTour(steps, buildTourTexts(t), restore) ?? undefined;
    }

    function whenReady() {
      const element = root.current;
      // the editor is loaded when its commands are in the ribbon
      const loading = withTools && !element?.querySelector("[contenteditable=true]");
      if (!element || loading || isDialogOpen(element) || isTourRunning() || document.hidden) {
        timer = window.setTimeout(whenReady, WAIT_MS);
        return;
      }
      if (withTools) setSetupShown(true);
      timer = window.setTimeout(() => void show().catch(restore), SETTLE_MS);
    }

    whenReady();
  }

  const startByItself = useEffectEvent(() => {
    const kind = mode === "editing" ? "editing" : "first";
    if (account && !hasSeen(account, kind)) start(kind);
  });

  useEffect(() => {
    if (!ready) return;
    startByItself();
    // another mode, another document or leaving takes the tour down
    return () => stop.current?.();
  }, [ready, mode]);

  return () => start("replay");
}
