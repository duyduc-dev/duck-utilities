// Keeps the link to the DuckAI desktop app: its token, its status for the side panel, and waking up to reconnect.

import { DESKTOP_URL, DesktopLink } from "../lib/desktop/link.ts";
import { DESKTOP_DISCONNECT, DESKTOP_PAIR, DESKTOP_STATUS } from "../lib/desktop/messages.ts";
import { handle } from "./external.ts";

const TOKEN_KEY = "desktopToken";
const ALARM = "duckai-desktop";
const PANEL = "src/sidepanel/index.html";

const token = {
  get: async () => (await chrome.storage.local.get(TOKEN_KEY))[TOKEN_KEY] as string | undefined,
  async set(value: string) {
    await chrome.storage.local.set({ [TOKEN_KEY]: value });
    // brings the worker back after Chrome has stopped it, e.g. while the app was closed
    await chrome.alarms.create(ALARM, { periodInMinutes: 0.5 });
  },
  async clear() {
    await chrome.storage.local.remove(TOKEN_KEY);
    await chrome.alarms.clear(ALARM);
  },
};

export function listenForDesktop() {
  // scripts run in web pages have no business with the token
  void chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
  const link = new DesktopLink({
    url: DESKTOP_URL,
    version: chrome.runtime.getManifest().version,
    extensionId: chrome.runtime.id,
    token,
    handle: (request) => handle(request, { kind: "desktop" }),
    onStatus: (status) => void chrome.storage.session.set({ [DESKTOP_STATUS]: status }),
  });

  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    // Only the side panel: scripts in web pages have a web page as their url.
    if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL(PANEL))) return;
    const job = request?.type === DESKTOP_PAIR ? link.pair(String(request.code ?? ""))
      : request?.type === DESKTOP_DISCONNECT ? link.disconnect()
      : undefined;
    if (!job) return;
    job.then(() => sendResponse({}), (error: Error) => sendResponse({ error: error.message }));
    return true;
  });
  chrome.alarms.onAlarm.addListener((alarm) => void (alarm.name === ALARM && link.start()));
  chrome.runtime.onStartup.addListener(() => void link.start());
  void link.start();
}
