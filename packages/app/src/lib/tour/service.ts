import type { Translate } from "@/i18n/models";
import type { TourTexts } from "./models";

/** The library is no part of any page: it is loaded when a tour starts. */
export const loadTourRunner = () => import("./lazyService");

export const buildTourTexts = (t: Translate): TourTexts => ({
  next: t("common:tour.next"),
  previous: t("common:tour.previous"),
  done: t("common:tour.done"),
  close: t("common:actions.close"),
  // the library fills these two in
  progress: t("common:tour.progress", { current: "{{current}}", total: "{{total}}" }),
});

export const isShown = (element: Element) =>
  element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden";

/** Whether a tour, of any kind, is on screen. */
export const isTourRunning = () => document.body.classList.contains("driver-active");

/** A dialog `root` is not itself inside of: a tour does not start over one. */
export const isDialogOpen = (root?: Element) =>
  [...document.querySelectorAll('[role="dialog"], [role="alertdialog"], dialog[open]')].some(
    (dialog) => !(root && dialog.contains(root)) && isShown(dialog),
  );
