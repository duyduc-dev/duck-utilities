import type { Translate } from "@/i18n";
import type { ArtifactMode } from "@/containers/ArtifactView/models";
import type {
  EditingTarget,
  HeaderTarget,
  Seen,
  SeenKind,
  TourKind,
  TourTarget,
  TourTexts,
} from "./models";

const STORAGE_KEY = "duckutils-artifact-tour";

const HEADER: HeaderTarget[] = ["mode", "history", "copyLink", "copy", "download", "fullScreen"];

const EDITING: EditingTarget[] = [
  "setup",
  "tabHome",
  "groupHistory",
  "groupFont",
  "groupParagraph",
  "groupStyles",
  "groupInsert",
  "tabLayout",
];

/** The library is not part of the document view: it is loaded when a tour starts. */
export const loadTourRunner = () => import("./lazyService");

export const buildTourTexts = (t: Translate): TourTexts => ({
  next: t("artifacts:tour.next"),
  previous: t("artifacts:tour.previous"),
  done: t("artifacts:tour.done"),
  close: t("common:actions.close"),
  // the library fills these two in
  progress: t("artifacts:tour.progress", {
    current: "{{current}}",
    total: "{{total}}",
  }),
});

function targetsOf(kind: TourKind, mode: ArtifactMode): TourTarget[] {
  if (kind === "editing") return ["mode", ...EDITING];
  return mode === "editing" ? [...HEADER, ...EDITING, "help"] : [...HEADER, "help"];
}

function textKeyOf(target: TourTarget, kind: TourKind, mode: ArtifactMode) {
  if (target !== "mode") return target;
  if (kind === "editing") return "offer";
  return mode === "editing" ? "modeEditing" : "modeViewing";
}

const isShown = (element: Element) =>
  element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden";

/** The steps for what is on screen now, in the current mode and width. */
export function stepsOf(root: Element, kind: TourKind, mode: ArtifactMode, t: Translate) {
  return targetsOf(kind, mode).flatMap((target) => {
    const element = root.querySelector(`[data-tour="${target}"]`);
    if (!element || !isShown(element)) return [];
    const key = textKeyOf(target, kind, mode);
    return [
      {
        element,
        popover: {
          title: t(`artifacts:tour.${key}.title`),
          description: t(`artifacts:tour.${key}.text`),
        },
      },
    ];
  });
}

function readSeen(): Seen {
  try {
    return (JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Seen) ?? {};
  } catch {
    return {};
  }
}

export const hasSeen = (account: string, kind: SeenKind) => !!readSeen()[account]?.[kind];

export function markSeen(account: string, kind: SeenKind) {
  const seen = readSeen();
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...seen,
        [account]: { ...seen[account], [kind]: true },
      }),
    );
  } catch {
    // storage can be blocked: the tour is then offered again next time
  }
}

/** A dialog the view is not itself inside of: the tour does not start over one. */
export const isDialogOpen = (root: Element) =>
  [...document.querySelectorAll('[role="dialog"], [role="alertdialog"], dialog[open]')].some(
    (dialog) => !dialog.contains(root) && isShown(dialog),
  );
