import { useEffect, useState } from "react";
import { usePlatform } from "@duckutils/platform/react";
import type { BrowserStatus } from "@duckutils/platform/models";

const DISCONNECTED: BrowserStatus = { connected: false };

export interface BrowserPairingState {
  status: BrowserStatus;
  /** Null until the code is made, or when the bridge did not answer. */
  code: string | null;
  failed: boolean;
  reset: () => Promise<void>;
}

/** The connection of the browser extension to this app, and the code that pairs them. */
export function useBrowserPairing(): BrowserPairingState {
  const browser = usePlatform().browser;
  const [status, setStatus] = useState<BrowserStatus>(DISCONNECTED);
  const [code, setCode] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!browser) return;
    let isStale = false;
    const apply = (next: BrowserStatus) => {
      if (!isStale) setStatus(next);
    };
    browser.status().then(apply, () => apply(DISCONNECTED));
    const stop = browser.subscribe(apply);
    browser.pairing?.code().then(
      (next) => {
        if (!isStale) setCode(next);
      },
      () => {
        if (!isStale) setFailed(true);
      },
    );
    return () => {
      isStale = true;
      stop();
    };
  }, [browser]);

  async function reset() {
    if (!browser?.pairing) return;
    try {
      await browser.pairing.reset();
      setCode(await browser.pairing.code());
      setStatus(DISCONNECTED);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }

  return { status, code, failed, reset };
}
