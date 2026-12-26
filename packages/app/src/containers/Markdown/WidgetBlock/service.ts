/*
 * A widget is HTML written by the model, so it is untrusted. It only ever runs in an iframe sandboxed with
 * "allow-scripts" (an opaque origin: no cookies, storage or access to the app) under the CSP below. That CSP does
 * not stop the frame from navigating itself away; the frame-src rule in index.html does. Keep both.
 */
export const WIDGET_SANDBOX = "allow-scripts";

const CSP =
  "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:";

const HEIGHT_MESSAGE = "widget-height";
export const THEME_MESSAGE = "widget-theme";
const ACTIVE_MESSAGE = "widget-active";
const PORT_MESSAGE = "widget-port";

/** The longest message a widget may send as the user's. */
const MAX_SEND_LENGTH = 1000;

const MIN_HEIGHT = 40;
const MAX_HEIGHT = 1200;

type WidgetTheme = "light" | "dark";

// The colors of the app (styles/globals.css, the glass tokens), which the frame cannot read.
// :where() has no specificity, so any style of the widget wins over these.
// The app's font cannot be loaded under the CSP: it is used only if the system has it.
const BASE_STYLE = `
:where(html){color-scheme:light;--fg:#14161a;--bg:#ffffff;--muted:rgba(20,22,26,.045);--line:rgba(20,22,26,.14);--ring:rgba(20,22,26,.4);color:var(--fg);background:transparent}
:where(html[data-theme="dark"]){color-scheme:dark;--fg:#eef0f3;--bg:#20242b;--muted:rgba(255,255,255,.08);--line:rgba(255,255,255,.16);--ring:rgba(238,240,243,.45)}
:where(*,*::before,*::after){box-sizing:border-box}
:where(body){margin:0;padding:0;display:flow-root;font:13px/1.5 Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
:where(code,kbd,pre,samp){font-family:"JetBrains Mono Variable","JetBrains Mono",ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
:where(a){color:inherit}
:where(button,input,select,textarea){font:inherit;color:inherit}
:where(input[type="range"],input[type="checkbox"],input[type="radio"]){accent-color:var(--fg)}
:where(button,input[type="button"],input[type="submit"],input[type="reset"],select,textarea,input:not([type="range"],[type="checkbox"],[type="radio"],[type="color"],[type="file"],[type="image"],[type="button"],[type="submit"],[type="reset"])){border:1px solid var(--line);border-radius:12px;background:transparent;padding:5px 12px;min-height:32px}
:where(button,input[type="button"],input[type="submit"],input[type="reset"],select){cursor:pointer}
:where(button,input[type="button"],input[type="submit"],input[type="reset"],select):where(:hover:not(:disabled)){background:var(--muted)}
:where(button,input,select,textarea):where(:focus-visible){border-color:var(--ring);outline:2px solid var(--ring);outline-offset:-2px}
:where(button,input,select,textarea):where(:disabled){cursor:default;opacity:.5}
:where(option){background:var(--bg);color:var(--fg)}
`;

// Runs before the widget's own markup, so broken markup cannot swallow it.
// window.duck.send works only while a real click is being handled (pressing Enter on a button is one), once per
// click, and posts through a port only this script holds. The widget's own code can make up neither, so what
// this needs is taken before that code can replace it.
const BRIDGE = `
(() => {
  const currentEvent = Object.getOwnPropertyDescriptor(window, "event").get.bind(window);
  const typeOf = Function.prototype.call.bind(Object.getOwnPropertyDescriptor(Event.prototype, "type").get);
  const channel = new MessageChannel();
  const post = channel.port1.postMessage.bind(channel.port1);
  parent.postMessage({ type: "${PORT_MESSAGE}" }, "*", [channel.port2]);
  let used;
  const send = (text) => {
    const event = currentEvent();
    // isTrusted cannot be redefined: it is false for click() and dispatchEvent()
    if (!event || event === used || !event.isTrusted || typeOf(event) !== "click") return;
    used = event;
    post({ text: String(text) });
  };
  // configurable, so a widget may still declare its own "const duck"
  Object.defineProperty(window, "duck", { value: Object.freeze({ send }), configurable: true });

  // CSP does not cover WebRTC, which can reach the network
  for (const name of ["RTCPeerConnection", "webkitRTCPeerConnection"]) {
    try { Object.defineProperty(window, name, { value: undefined }); } catch {}
  }
  const root = document.documentElement;
  const report = () =>
    parent.postMessage({ type: "${HEIGHT_MESSAGE}", height: root.getBoundingClientRect().height }, "*");
  addEventListener("message", (event) => {
    if (event.source !== parent || event.data?.type !== "${THEME_MESSAGE}") return;
    const dark = event.data.theme === "dark";
    root.dataset.theme = dark ? "dark" : "light";
    root.classList.toggle("dark", dark);
    report();
  });
  const observer = new ResizeObserver(report);
  observer.observe(root);
  addEventListener("load", report);
  // the page cannot see the pointer or the focus inside the frame, so they are reported to it
  const tell = (input, active) => parent.postMessage({ type: "${ACTIVE_MESSAGE}", input, active }, "*");
  addEventListener("pointermove", () => tell("pointer", true));
  addEventListener("pointerout", (event) => { if (!event.relatedTarget) tell("pointer", false); });
  addEventListener("focusin", (event) => tell("keyboard", event.target.matches(":focus-visible")));
  addEventListener("focusout", () => tell("keyboard", false));
})();
`;

/** The document of the iframe. The CSP comes first, before anything it has to govern. */
export function widgetDocument(code: string, theme: WidgetTheme) {
  const dark = theme === "dark" ? ' class="dark"' : "";
  return `<!doctype html>
<html data-theme="${theme}"${dark}>
<head>
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta http-equiv="x-dns-prefetch-control" content="off">
<meta charset="utf-8">
<style>${BASE_STYLE}</style>
<script>${BRIDGE}</script>
</head>
<body>
${code}
</body>
</html>`;
}

/** The height a message asks for, kept within bounds; null if it is not a usable height message. */
export function requestedHeight(data: unknown) {
  if (typeof data !== "object" || data === null) return null;
  const { type, height } = data as { type?: unknown; height?: unknown };
  // 0 is what a hidden frame reports: keep the last height
  if (type !== HEIGHT_MESSAGE || typeof height !== "number" || !(height > 0)) return null;
  return Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.ceil(height)));
}

export type WidgetInput = "pointer" | "keyboard";

/** A report that the pointer or the keyboard focus is in the frame or has left it; null for other messages. */
export function reportedActive(data: unknown) {
  if (typeof data !== "object" || data === null) return null;
  const { type, input, active } = data as { type?: unknown; input?: unknown; active?: unknown };
  if (type !== ACTIVE_MESSAGE || typeof active !== "boolean") return null;
  if (input !== "pointer" && input !== "keyboard") return null;
  return { input: input as WidgetInput, active };
}

/** Whether this is the message that hands over the frame's port. */
export function isPortMessage(data: unknown) {
  return (
    typeof data === "object" && data !== null && (data as { type?: unknown }).type === PORT_MESSAGE
  );
}

/** The text a widget asks to send, trimmed; null if it may not be sent. */
export function sendableText(data: unknown) {
  if (typeof data !== "object" || data === null) return null;
  const { text } = data as { text?: unknown };
  if (typeof text !== "string") return null;
  const trimmed = text.trim();
  return trimmed && trimmed.length <= MAX_SEND_LENGTH ? trimmed : null;
}
