import type { Translate } from "@/i18n/models";
import { isShown } from "@/lib/tour/service";
import type { ArtifactMode } from "@/containers/ArtifactView/models";
import type { EditingTarget, HeaderTarget, Seen, SeenKind, TourKind, TourTarget } from "./models";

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

function targetsOf(kind: TourKind, mode: ArtifactMode): TourTarget[] {
  if (kind === "editing") return ["mode", ...EDITING];
  return mode === "editing" ? [...HEADER, ...EDITING, "help"] : [...HEADER, "help"];
}

function textKeyOf(target: TourTarget, kind: TourKind, mode: ArtifactMode) {
  if (target !== "mode") return target;
  if (kind === "editing") return "offer";
  return mode === "editing" ? "modeEditing" : "modeViewing";
}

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
