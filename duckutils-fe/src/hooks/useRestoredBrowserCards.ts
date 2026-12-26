import { useEffect } from "react";
import { browserCaptureDeps } from "@/hooks/browserCaptureDeps";
import { isBrowserEnabled } from "@/lib/browser/constants";
import { restoreCards } from "@/utilities/browserCapture";

/** When a chat opens, shows again the browser cards saved in this browser for its replies. */
export function useRestoredBrowserCards(chatId: string | undefined) {
  useEffect(() => {
    if (!chatId || !isBrowserEnabled()) return;
    let isStale = false;
    void restoreCards(chatId, browserCaptureDeps, () => isStale);
    return () => {
      isStale = true;
    };
  }, [chatId]);
}
