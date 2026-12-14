import type { UsageWindow } from "@/api/usage/models";
import type { WindowState } from "./models";

/** How far a window is, in use and in time. One that has ended counts as not started. */
export function windowState(window: UsageWindow, now: number): WindowState {
  const { limit, used, startedAt, resetsAt, windowSeconds } = window;
  const active = !!startedAt && !!resetsAt && Date.parse(resetsAt) > now;
  const elapsed = active
    ? Math.min(Math.max((now - Date.parse(startedAt)) / 1000, 0), windowSeconds)
    : 0;
  let percent: number | null = null;
  if (limit !== null) {
    // 100 is kept for a limit that is really used up
    if (!active) percent = 0;
    else percent = used >= limit ? 100 : Math.min(99, Math.round((used / limit) * 100));
  }
  return { active, used: active ? used : 0, percent, elapsed };
}
