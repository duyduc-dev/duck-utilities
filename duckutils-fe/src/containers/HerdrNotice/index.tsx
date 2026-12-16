import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ClockIcon, ListChecksIcon, PlusIcon, WrenchIcon } from "@phosphor-icons/react";
import { Button } from "@/components/Button";
import { ClaudeIcon } from "@/components/ClaudeIcon";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/Dialog";
import { Logo } from "@/components/Logo";
import { useAuthStore } from "@/hooks/useAuthStore";
import { useT } from "@/i18n";
import type { EndTour } from "@/lib/tour/models";
import { buildTourTexts, loadTourRunner } from "@/lib/tour/service";
import { useCurrentUser } from "@/queries/auth/authUser";
import { isHerdrToolEnabled } from "@/utilities/featureFlags";
import { createHerdrNotice } from "@/utilities/herdrNotice";
import { buildPickerSteps, waitForPicker } from "./service";

const notice = createHerdrNotice(() => window.localStorage);

// the users it was shown to since the page was loaded: it comes once per session at most
const shownThisSession = new Set<string>();

// the one fixed colour: Claude's orange. Everything else follows the theme.
const TILE = "grid size-16 place-items-center rounded-2xl border bg-background shadow-sm";

/** Tells a user who can use the Claude agent about it, once per user and browser. */
export function HerdrNotice() {
  const { t } = useT();
  const userId = useCurrentUser().data?.id ?? "";
  // what is saved is for the user themself: an admin signed in as them must not use it up
  const impersonating = useAuthStore((state) => !!state.impersonation);
  const [open, setOpen] = useState(false);
  const confirmButton = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();
  // the tour that shows where the model picker is, after the notice
  const endTour = useRef<EndTour | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      endTour.current?.();
    };
  }, []);

  async function startTour() {
    // the model picker is in the chat's message box
    await navigate({ to: "/chat" });
    const found = await waitForPicker();
    if (!found || !alive.current) return;
    const { runTour } = await loadTourRunner();
    if (!alive.current) return;
    endTour.current = runTour(buildPickerSteps(t), buildTourTexts(t), () => {
      endTour.current = null;
    });
  }

  useEffect(() => {
    if (!userId || impersonating || shownThisSession.has(userId) || notice.hasSeen(userId)) return;

    let cancelled = false;
    // a flag that is loading, off, or failed to load shows nothing
    void isHerdrToolEnabled().then((enabled) => {
      if (cancelled || !enabled) return;
      shownThisSession.add(userId);
      setOpen(true);
    });
    return () => {
      cancelled = true;
    };
  }, [userId, impersonating]);

  // every way of closing it (button, Escape, a click outside, the icon) counts as seen
  function handleOpenChange(next: boolean) {
    if (next) return;
    notice.markSeen(userId);
    setOpen(false);
    // a tour that fails to start must not break closing the notice
    void startTour().catch(() => {});
  }

  const features = [
    { icon: ListChecksIcon, text: t("chat:herdrNotice.picker") },
    { icon: WrenchIcon, text: t("chat:herdrNotice.tools") },
    { icon: ClockIcon, text: t("chat:herdrNotice.finish") },
  ];

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        initialFocus={confirmButton}
        className="max-h-[calc(100dvh-2rem)] max-w-md gap-0 overflow-x-hidden overflow-y-auto p-0"
      >
        <div className="flex flex-col items-center gap-5 bg-linear-to-br from-[#D97757]/30 via-primary/10 to-transparent px-6 pt-9 pb-7 text-center motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95 motion-safe:duration-500">
          <div className="flex items-start gap-3">
            <div className="flex w-24 flex-col items-center gap-1.5">
              <div className={`${TILE} motion-safe:animate-notice-float`}>
                <Logo className="size-9 text-foreground" />
              </div>
              <span className="font-medium">{t("chat:herdrNotice.appName")}</span>
            </div>
            <PlusIcon aria-hidden className="mt-6 size-4 shrink-0 text-muted-foreground" />
            <div className="flex w-24 flex-col items-center gap-1.5">
              <div className={`${TILE} motion-safe:animate-notice-float [animation-delay:-1.5s]`}>
                <ClaudeIcon className="size-9 text-[#D97757]" />
              </div>
              <span className="font-medium">{t("chat:herdrNotice.claudeName")}</span>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <DialogTitle className="text-xl leading-snug">{t("chat:herdrNotice.title")}</DialogTitle>
            <DialogDescription className="text-sm/relaxed text-foreground/80">
              {t("chat:herdrNotice.intro")}
            </DialogDescription>
          </div>
        </div>

        <ul className="flex flex-col gap-3 px-6 pt-5">
          {features.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-start gap-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#D97757]/15 text-[#B5502C] dark:text-[#E8997B]">
                <Icon aria-hidden className="size-4" />
              </span>
              <span className="pt-1 text-foreground/90">{text}</span>
            </li>
          ))}
        </ul>

        <DialogFooter className="p-6">
          <Button
            ref={confirmButton}
            type="button"
            onClick={() => handleOpenChange(false)}
            className="h-10 w-full rounded-full bg-[#D97757] px-6 text-sm font-semibold text-[#1c1917] transition-colors hover:bg-[#E08B6E] focus-visible:ring-2 focus-visible:ring-[#D97757]/60 focus-visible:ring-offset-2 focus-visible:ring-offset-popover"
          >
            {t("chat:herdrNotice.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
