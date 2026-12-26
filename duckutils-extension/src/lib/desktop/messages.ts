// Between the side panel and the background: the link to the DuckAI desktop app.

export const PAIR_CODE_LENGTH = 8;

/** The code without the spaces or dashes a user may type; the app itself reads any case. */
export const bareCode = (typed: string) => typed.replace(/[\s-]/g, "");

export interface LinkStatus {
  state: "off" | "connecting" | "connected" | "retrying";
  /** A token is stored, or about to be. */
  paired: boolean;
  error?: string;
}

/** chrome.storage.session key of the LinkStatus. */
export const DESKTOP_STATUS = "desktopStatus";
export const DESKTOP_PAIR = "duckai-desktop-pair";
export const DESKTOP_DISCONNECT = "duckai-desktop-disconnect";
