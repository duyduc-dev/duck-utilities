import type { UsageLimits, UsageReset } from "@/api/usage/models";
import type { Translate } from "@/i18n/models";

export interface ResetTourStore {
  /** Somebody asked for the tour, and it has not started yet. */
  requested: boolean;
  request: () => void;
  clear: () => void;
}

/** By account, the ids of the resets already shown. */
export type ShownResets = Partial<Record<string, string[]>>;

export interface ResetStepsInput {
  resets: UsageReset[];
  limits: UsageLimits;
  /** The sidebar is closed away, as on a phone. */
  narrow: boolean;
  t: Translate;
  language: string;
  openSidebar: () => void;
  openSettings: () => void;
}
