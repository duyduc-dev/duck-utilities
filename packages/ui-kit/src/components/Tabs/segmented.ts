/*
 * A row of tabs is one compact segmented control, never a bar across the page: a small pill of glass-strong with a
 * hairline edge and 4px of padding, each tab a rounded pill and the active one ink. The row scrolls sideways when it
 * is wider than its room. The focus ring sits inside, so the scrolling box does not cut it.
 */
export const SEGMENTED_LIST =
  "inline-flex w-fit max-w-full items-center gap-1 overflow-x-auto overflow-y-hidden rounded-[20px] border border-edge bg-glass-strong p-1 whitespace-nowrap shadow-[var(--highlight)]";

export const SEGMENTED_TAB =
  "inline-flex shrink-0 items-center justify-center rounded-[14px] px-3 py-1.5 text-sm text-muted-foreground outline-none transition-colors duration-120 ease-calm hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:pointer-events-none disabled:opacity-70";

export const SEGMENTED_TAB_ACTIVE =
  "bg-ink font-medium text-ink-foreground hover:text-ink-foreground";
