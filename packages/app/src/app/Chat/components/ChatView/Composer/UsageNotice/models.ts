import type { ResetScope, UsageReset, UsageScope } from "@/api/usage/models";
import type { UsageLevel } from "@/utilities/models";

export interface Warning {
  scope: UsageScope;
  percent: number;
  /** A warning dismissed at one level is shown again at the next. */
  level: UsageLevel;
  resetsAt: string | null;
}

/** What was dismissed, per account and window kind: up to which level, in the window ending when. */
export type Dismissed = Partial<Record<string, { resetsAt: string | null; level: number }>>;

/** A kind of reset to tell about. */
export interface ResetOfferData {
  scope: ResetScope;
  /** How much of what it clears is used now. */
  used: string;
  /** The one that expires first: the one used. */
  reset: UsageReset;
  total: number;
  /** What it clears. */
  clears: string;
  /** Said when it is not enough to chat again. */
  warning: string;
  /** Using it would not let them chat again: it is not offered here. */
  useless: boolean;
}

/** A reset just used from here. */
export interface UsedReset {
  account: string;
  scope: ResetScope;
  /** The refusal on screen then, which the reset may have answered. */
  refused: object | null;
}
