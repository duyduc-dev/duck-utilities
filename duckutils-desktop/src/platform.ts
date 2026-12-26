import type { Platform } from "@duckutils/platform/models";
import { createWebPlatform } from "@duckutils/platform/web";

/** The window buttons of macOS (overlay title bar) sit over the top 28px of the page; this leaves a margin. */
const MAC_TITLEBAR_INSET = 36;

/**
 * Until the Rust side exists (packages/platform/DESKTOP_CONTRACT.md), the desktop app calls the API the way the
 * web does, at VITE_API_URL, and keeps the session in the webview's local storage.
 */
export function createDesktopPlatform(): Platform {
  const web = createWebPlatform({
    apiUrl: import.meta.env.VITE_API_URL ?? "http://localhost:8080/api",
    browserExtension: false,
  });
  const isMac = navigator.userAgent.includes("Mac");
  return { ...web, kind: "desktop", titlebarInset: isMac ? MAC_TITLEBAR_INSET : 0 };
}
