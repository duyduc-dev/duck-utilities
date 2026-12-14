export interface WindowState {
  /** Opened by a use and not yet over. */
  active: boolean;
  used: number;
  /** Null without a limit. */
  percent: number | null;
  /** Seconds of the window gone by. */
  elapsed: number;
}
