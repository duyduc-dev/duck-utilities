// The buttons of the bar on the page.

import { isAllowedOrigin } from "./config.ts";
import { dismissOnPage } from "./confirm.ts";
import * as control from "./control.ts";
import * as indicator from "./indicator.ts";
import { lose, release, running, STOP_MS, stopped, enableGating } from "./session.ts";

/** Brings the chat's tab to the front. */
async function openChat() {
  const tabs = await chrome.tabs.query({});
  const chat = tabs.find((tab) => URL.canParse(tab.url ?? "") && isAllowedOrigin(new URL(tab.url!).origin));
  if (!chat) return;
  await chrome.tabs.update(chat.id!, { active: true });
  await chrome.windows.update(chat.windowId, { focused: true });
}

// Cuts off what runs on the tab and takes the picture away, for "Stop" and "Take over".
async function cutOff(tabId: number, reason: string) {
  void dismissOnPage(tabId);
  const target = running.get(tabId);
  if (target) void chrome.debugger.detach(target).catch(() => {});
  void release(tabId);
  void lose(tabId, reason);
  await indicator.clear(tabId);
}

async function onControl(tabId: number, what: unknown) {
  if (what === "pause" || what === "resume") {
    const paused = what === "pause";
    await control.update(tabId, (state) => void (state.paused = paused));
    await indicator.set(tabId, { paused });
  } else if (what === "minimise" || what === "expand") {
    const minimised = what === "minimise";
    await control.update(tabId, (state) => void (state.minimised = minimised));
    await indicator.set(tabId, { minimised });
  } else if (what === "take_over") {
    // written first, so what is cut off reports this
    await control.update(tabId, (state) => {
      state.took = { runId: state.runId };
      delete state.paused;
    });
    await cutOff(tabId, "The user took over this tab");
  }
}

/** For the background only: the buttons of the bar on the page. */
export function listenForControls() {
  enableGating();
  chrome.runtime.onMessage.addListener((request, sender) => {
    const tabId = sender.tab?.id;
    if (sender.id !== chrome.runtime.id || tabId === undefined) return;
    if (request?.type === indicator.OPEN_CHAT_MESSAGE) void openChat();
    if (request?.type === indicator.CONTROL_MESSAGE) void onControl(tabId, request.what);
    if (request?.type !== indicator.STOP_MESSAGE) return;
    stopped.set(tabId, Date.now() + STOP_MS);
    // held actions then end with the Stop error
    void control.update(tabId, (state) => void delete state.paused);
    void cutOff(tabId, "The user pressed Stop on this tab");
  });
  chrome.tabs.onRemoved.addListener((tabId) => void control.forget(tabId));
  // a paused tab keeps its bar when the worker starts again
  void control.pausedTabs().then((tabs) => {
    for (const { tabId, control: state } of tabs) void indicator.set(tabId, { paused: true, minimised: state.minimised, step: state.step });
  });
}
