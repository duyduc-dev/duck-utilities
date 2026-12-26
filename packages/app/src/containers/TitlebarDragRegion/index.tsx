import type { CSSProperties } from "react";
import { usePlatform } from "@duckutils/platform/react";

// Tauri reads the attribute, the webview's own drag needs the style; a double click then maximises the window
const STRIP_STYLE: CSSProperties = {
  height: "var(--titlebar-inset)",
  WebkitAppRegion: "drag",
} as CSSProperties;

/**
 * The strip at the top of a window whose buttons are drawn over the page: it moves the window. Transparent, above the
 * page and below dialogs (z-50). Nothing is under it, as the page starts below the inset.
 */
export function TitlebarDragRegion() {
  const inset = usePlatform().titlebarInset ?? 0;
  if (inset <= 0) return null;

  return (
    <div
      data-tauri-drag-region
      aria-hidden
      className="fixed inset-x-0 top-0 z-40 select-none"
      style={STRIP_STYLE}
    />
  );
}
