import { useEffect, useState } from "react";
import { getPlatform } from "@duckutils/platform/registry";
import { isBrowserEnabled } from "@/lib/browser/constants";
import { pingExtension } from "@/lib/browser/service";

export interface BrowserConnection {
  /** The extension answered the last ping: the browser is on, with nothing to switch. */
  connected: boolean;
}

/**
 * Whether the browser can be reached from this app, checked on opening a chat and whenever the platform says the
 * status may have changed (coming back to the page; the desktop bridge pairing or losing the extension).
 */
export function useBrowserConnection(chatId: string | undefined): BrowserConnection {
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    // switched off: nothing is asked of the extension, and no listener is needed
    const browser = getPlatform().browser;
    if (!isBrowserEnabled() || !browser) return;
    let isStale = false;
    void pingExtension().then((isConnected) => {
      if (!isStale) setConnected(isConnected);
    });
    const stop = browser.subscribe((status) => {
      if (!isStale) setConnected(status.connected);
    });
    return () => {
      isStale = true;
      stop();
    };
  }, [chatId]);

  return { connected };
}
