import { useEffect, useState } from "react";
import { DESKTOP_DISCONNECT, DESKTOP_PAIR, DESKTOP_STATUS } from "../../../lib/desktop/messages.ts";
import type { LinkStatus } from "../../../lib/desktop/messages.ts";

const OFF: LinkStatus = { state: "off", paired: false };

/** The link's status, and the two things the user can do with it. */
export function useDesktopLink() {
  const [status, setStatus] = useState<LinkStatus>(OFF);

  useEffect(() => {
    void chrome.storage.session.get(DESKTOP_STATUS).then((stored) => setStatus((stored[DESKTOP_STATUS] as LinkStatus) ?? OFF));
    const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === "session" && changes[DESKTOP_STATUS]) setStatus(changes[DESKTOP_STATUS].newValue as LinkStatus);
    };
    chrome.storage.onChanged.addListener(changed);
    return () => chrome.storage.onChanged.removeListener(changed);
  }, []);

  /** Resolves with what was wrong with the code, if anything. */
  async function connect(code: string) {
    const reply: { error?: string } = await chrome.runtime.sendMessage({ type: DESKTOP_PAIR, code });
    return reply.error;
  }

  const disconnect = () => chrome.runtime.sendMessage({ type: DESKTOP_DISCONNECT });

  return { status, connect, disconnect };
}
