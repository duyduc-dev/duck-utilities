import { useEffect, useEffectEvent, useState } from "react";
import { isBrowserEnabled } from "@/lib/browser/constants";
import { pingExtension } from "@/lib/browser/service";

export interface BrowserConnection {
  /** The extension answered the last ping: the browser is on, with nothing to switch. */
  connected: boolean;
}

/** Whether the Duck extension can be reached from this page, checked on opening a chat and on coming back. */
export function useBrowserConnection(chatId: string | undefined): BrowserConnection {
  const [connected, setConnected] = useState(false);

  const check = useEffectEvent(async () => setConnected(await pingExtension()));

  useEffect(() => {
    // switched off: nothing is asked of the extension, and no listener is needed
    if (!isBrowserEnabled()) return;
    void check();
    const handleVisibility = () => {
      if (document.visibilityState === "visible") void check();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [chatId]);

  return { connected };
}
