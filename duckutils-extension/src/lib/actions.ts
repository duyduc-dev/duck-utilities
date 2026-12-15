// What DuckUtils can do to a tab. Each action attaches the debugger and detaches when done,
// so Chrome's "started debugging" banner is only there while something is happening.

import { READ_LIMIT } from "./protocol.ts";

type Send = (method: string, params?: Record<string, unknown>) => Promise<any>;

export interface PageElement {
  tag: string;
  label: string;
}

async function withDebugger<T>(tabId: number, work: (send: Send) => Promise<T>) {
  const target = { tabId };
  await chrome.debugger.attach(target, "1.3");
  try {
    return await work((method, params) => chrome.debugger.sendCommand(target, method, params));
  } finally {
    await chrome.debugger.detach(target).catch(() => {});
  }
}

async function evaluate(send: Send, expression: string) {
  const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, returnByValue: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
}

// The two functions below are sent to the page as source text, so they use nothing from this file.
// Field values are not read, so typed passwords stay in the page.
const FIND_ELEMENTS = `(() => {
  const selector = "a[href], button, input:not([type=hidden]), textarea, select, [role=button], [contenteditable=true]";
  const elements = [...document.querySelectorAll(selector)]
    .filter((element) => element.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
    .slice(0, 100);
  window.__duckElements = elements;
  return elements.map((element) => {
    const buttonValue = element.tagName === "INPUT" && ["button", "submit"].includes(element.type) ? element.value : "";
    const label = element.getAttribute("aria-label") || element.innerText || buttonValue || element.placeholder || element.name || "";
    return { tag: element.tagName.toLowerCase(), label: label.trim().replace(/\\s+/g, " ").slice(0, 60) };
  });
})()`;

const elementCentre = (index: number) => `(() => {
  const element = window.__duckElements?.[${index}];
  if (!element?.isConnected) return null;
  element.scrollIntoView({ block: "center", inline: "center" });
  const box = element.getBoundingClientRect();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
})()`;

async function clickElement(send: Send, index: number) {
  const point = await evaluate(send, elementCentre(index));
  if (!point) throw new Error('That element is gone. Send "list" again.');
  for (const type of ["mousePressed", "mouseReleased"]) {
    await send("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: 1 });
  }
}

export const screenshot = (tabId: number) =>
  withDebugger<string>(tabId, async (send) => (await send("Page.captureScreenshot", { format: "png" })).data);

export const list = (tabId: number) =>
  withDebugger<PageElement[]>(tabId, (send) => evaluate(send, FIND_ELEMENTS));

export const click = (tabId: number, index: number) => withDebugger(tabId, (send) => clickElement(send, index));

export const type = (tabId: number, index: number, text: string) =>
  withDebugger(tabId, async (send) => {
    await clickElement(send, index);
    await send("Input.insertText", { text });
  });

// Visible text of the page. Input values are not part of innerText, so passwords stay in the page.
export const read = (tabId: number) =>
  withDebugger<string>(tabId, (send) =>
    evaluate(send, `(document.body?.innerText ?? "").slice(0, ${READ_LIMIT})`),
  );
