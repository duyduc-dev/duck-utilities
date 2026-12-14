import type { RefObject } from "react";
import type { ArtifactMode } from "@/containers/ArtifactView/models";

/** The first look at a document, the first switch to Editing, or all of the current mode asked for again. */
export type TourKind = "first" | "editing" | "replay";

/** The tours that start by themselves, once. */
export type SeenKind = Exclude<TourKind, "replay">;

/** What the tour can point at above the document, in both modes. */
export type HeaderTarget = "mode" | "history" | "copyLink" | "copy" | "download" | "fullScreen";

/** What it can point at in Editing only. */
export type EditingTarget =
  | "setup"
  | "tabHome"
  | "groupHistory"
  | "groupFont"
  | "groupParagraph"
  | "groupStyles"
  | "groupInsert"
  | "tabLayout";

export type TourTarget = HeaderTarget | EditingTarget | "help";

/** By account, the tours already shown. */
export type Seen = Partial<Record<string, Partial<Record<SeenKind, boolean>>>>;

/** The words on the tour's card. */
export interface TourTexts {
  next: string;
  previous: string;
  done: string;
  close: string;
  progress: string;
}

export interface ArtifactTourOptions {
  root: RefObject<HTMLDivElement | null>;
  /** The document is on screen. */
  ready: boolean;
  mode: ArtifactMode;
  setupShown: boolean;
  setSetupShown: (shown: boolean) => void;
}
