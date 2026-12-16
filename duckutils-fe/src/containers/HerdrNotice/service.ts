import type { DriveStep } from "driver.js";
import type { Translate } from "@/i18n/models";
import { isDialogOpen, isShown } from "@/lib/tour/service";

const POLL_MS = 100;
const GIVE_UP_MS = 6000;

const PICKER = '[data-tour="modelPicker"]';

/** The one step of the tour: the model picker, where the Claude agent models are. */
export const buildPickerSteps = (t: Translate): DriveStep[] => [
  {
    element: PICKER,
    popover: {
      title: t("chat:herdrNotice.tour.title"),
      description: t("chat:herdrNotice.tour.description"),
      side: "top",
      align: "end",
      // one step: "1 of 1" would say nothing
      showProgress: false,
      showButtons: ["next"],
    },
  },
];

/**
 * Resolves true once the model picker is on screen, no dialog (the notice is still fading out) is
 * over it, and it has stopped moving; false if that does not happen in a few seconds.
 */
export function waitForPicker(): Promise<boolean> {
  return new Promise((resolve) => {
    const started = Date.now();
    let last = "";
    const timer = window.setInterval(() => {
      const element = document.querySelector(PICKER);
      const box = element && isShown(element) ? element.getBoundingClientRect() : null;
      const place = box ? `${box.x},${box.y},${box.width}` : "";
      const settled = !!place && place === last && !isDialogOpen();
      last = place;
      const timedOut = Date.now() - started > GIVE_UP_MS;
      if (!settled && !timedOut) return;
      window.clearInterval(timer);
      resolve(settled);
    }, POLL_MS);
  });
}
