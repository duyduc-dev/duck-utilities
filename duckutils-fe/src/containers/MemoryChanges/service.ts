import type { MemoryChange } from "@/api/memory/models";

/** What a reply showed as it was written, and the changes of it the server still holds. */
export function changesOf(
  live: MemoryChange[] = [],
  waiting: MemoryChange[] = [],
): MemoryChange[] {
  const shown = new Set(live.map((change) => change.suggestionId).filter(Boolean));
  return [...live, ...waiting.filter((change) => !shown.has(change.suggestionId))];
}
