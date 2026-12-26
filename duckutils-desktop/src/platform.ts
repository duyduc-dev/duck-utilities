import type { Platform, PlatformAuth } from "@duckutils/platform/models";
import { createWebPlatform } from "@duckutils/platform/web";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { createDesktopBrowser } from "./browser";
import { tauriHttp } from "./tauriHttp";

/** The window buttons of macOS (overlay title bar) sit over the top 28px of the page; this leaves a margin. */
const MAC_TITLEBAR_INSET = 36;

/** The session lives in the system's Keychain. */
const keychainAuth: PlatformAuth = {
  getToken: () => invoke<string | null>("auth_get"),
  setToken: (value) => invoke("auth_set", { value }),
  clear: () => invoke("auth_clear"),
};

/**
 * In the app, HTTP, the session and the browser go through Rust (packages/platform/DESKTOP_CONTRACT.md). In a
 * plain browser (`pnpm dev:web`) there is no Rust, so the web platform stands in.
 */
export function createDesktopPlatform(): Platform {
  const apiUrl = import.meta.env.VITE_API_URL || "http://localhost:8080/api";
  const web = createWebPlatform({ apiUrl, browserExtension: false });
  const titlebarInset = navigator.userAgent.includes("Mac") ? MAC_TITLEBAR_INSET : 0;
  if (!isTauri()) return { ...web, kind: "desktop", titlebarInset };

  const { browser, isEnabled } = createDesktopBrowser();
  return {
    ...web,
    kind: "desktop",
    titlebarInset,
    http: tauriHttp,
    auth: keychainAuth,
    // window.open does nothing in the webview
    openExternal: (url) => invoke("open_external", { url }),
    capabilities: {
      localFiles: false,
      coding: false,
      get browserExtension() {
        return isEnabled();
      },
    },
    browser,
  };
}
