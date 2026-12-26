import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type {
  BrowserCall,
  BrowserReply,
  BrowserStatus,
  PlatformBrowser,
} from "@duckutils/platform/models";

/** Whether the page runs inside the Tauri window: outside it (the dev server in a browser) there is no bridge. */
export const isTauri = (): boolean => "__TAURI_INTERNALS__" in window;

export interface DesktopBrowser {
  browser: PlatformBrowser;
  /** Whether the bridge to the extension is on; read each time the app asks `capabilities.browserExtension`. */
  isEnabled: () => boolean;
}

/**
 * The browser of the user, reached through the Rust side (packages/platform/DESKTOP_CONTRACT.md, section "browser"):
 * the extension connects to the desktop app, and the app sends it the assistant's calls.
 */
export function createDesktopBrowser(): DesktopBrowser {
  // switched off for a build that has no bridge; turned off for good if Rust says it has no such command
  let isEnabled = isTauri() && import.meta.env.VITE_DESKTOP_BROWSER !== "false";

  async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
    try {
      return await invoke<T>(command, args);
    } catch (error) {
      if (String(error).includes("not found")) isEnabled = false;
      throw error;
    }
  }

  async function request<Reply extends BrowserReply = BrowserReply>(
    req: BrowserCall,
    options?: { timeoutMs?: number },
  ): Promise<Reply> {
    try {
      return await call<Reply>("browser_request", { request: req, timeoutMs: options?.timeoutMs });
    } catch (error) {
      // the call never rejects: the assistant is told what went wrong
      return { id: req.id, ok: false, error: String(error) } as Reply;
    }
  }

  const status = (): Promise<BrowserStatus> =>
    call<BrowserStatus>("browser_status").catch(() => ({ connected: false }));

  function subscribe(callback: (status: BrowserStatus) => void): () => void {
    let isStopped = false;
    let unlisten: (() => void) | undefined;
    listen<BrowserStatus>("browser-status", (event) => callback(event.payload)).then(
      (stop) => {
        if (isStopped) stop();
        else unlisten = stop;
      },
      () => {},
    );
    return () => {
      isStopped = true;
      unlisten?.();
    };
  }

  const browser: PlatformBrowser = {
    request,
    status,
    subscribe,
    // no live pictures through Rust: the app takes screenshots one by one
    pairing: {
      code: () => call<string>("browser_pairing_code"),
      reset: () => call<void>("browser_pairing_reset"),
    },
  };

  return { browser, isEnabled: () => isEnabled };
}
