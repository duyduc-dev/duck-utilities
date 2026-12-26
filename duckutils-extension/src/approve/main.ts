// The approval window, for what cannot be asked on the page. Everything shown is set as text, never as markup.
import { CAN_RUN } from "../lib/build.ts";
import { APPROVAL_DECIDE, APPROVAL_GET, APPROVAL_HOLD } from "../lib/protocol.ts";
import type { PendingScript } from "../lib/protocol.ts";
import "./index.css";

const MIN_HEIGHT = 300;
const MAX_HEIGHT = 520;

const id = new URLSearchParams(location.search).get("id");
const byId = (name: string) => document.getElementById(name)!;
const card = byId("card");
const allow = byId("allow") as HTMLButtonElement;
const deny = byId("deny") as HTMLButtonElement;

const show = (name: string, text: string | undefined) => {
  const node = byId(name);
  node.textContent = text ?? "";
  node.hidden = !text;
};

// Control and direction characters can make code look like something else: show them as escapes.
const visible = (text: string) => text.replace(/[^\P{C}\n\t]/gu, (char) => `\\u{${char.codePointAt(0)!.toString(16)}}`);

const decide = async (allowed: boolean) => {
  await chrome.runtime.sendMessage({ type: APPROVAL_DECIDE, id, allowed });
  window.close();
};

// The window is as tall as its content, within limits. Chrome's debugging bar can take room later.
let fits = 0;
async function fit() {
  if (fits++ > 6) return;
  const own = await chrome.windows.getCurrent();
  const wanted = document.body.offsetHeight + (window.outerHeight - window.innerHeight);
  const height = Math.round(Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, wanted)));
  if (own.id !== undefined && Math.abs(height - window.outerHeight) > 2) await chrome.windows.update(own.id, { height });
}

function fill(pending: PendingScript) {
  const { ask } = pending;
  if (ask) {
    byId("title").textContent = ask.title;
    show("why", ask.why && `Why: ${ask.why}`);
    show("page", [ask.host, ask.pageTitle].filter(Boolean).join(" · "));
    const message = ask.textLabel === "About to be sent";
    // the conversation for a message, else the button or key
    show("chip", message && ask.where ? ask.where : ask.chip);
    show("label", ask.text ? (message ? "Message to send" : ask.textLabel) : ask.chip && "Button or key");
    byId("meta").hidden = !ask.text && !ask.chip;
    show("preview", ask.text && visible(ask.text));
    return;
  }
  show("page", `${pending.title} — ${pending.url}`);
  if (CAN_RUN) {
    byId("title").textContent = "Run code on this page?";
    show("warn", "The code can do anything you can do on this site, such as send messages or change your account. Deny it if you do not understand it.");
    allow.firstChild!.textContent = "Run it ";
    byId("enter").hidden = true;
    byId("preview").classList.add("code");
    show("preview", visible(pending.code));
  }
}

const pending: PendingScript | undefined = await chrome.runtime.sendMessage({ type: APPROVAL_GET, id });
if (!pending) window.close();
else {
  const { ask } = pending;
  fill(pending);
  card.focus(); // not on a button, so Enter means "Allow once"

  const total = pending.until - Date.now();
  let { until } = pending;
  let held: number | undefined; // what was left when the countdown stopped
  let hovered = false;
  const tick = () => {
    const rest = Math.max(0, held ?? until - Date.now());
    byId("left").textContent = `Auto-declines in ${Math.ceil(rest / 1000)} s${held === undefined ? "" : " (paused)"}`;
    byId("fill").style.width = `${Math.min(100, (rest / total) * 100)}%`;
  };
  // the worker keeps the time; hovering or a focused button stops it, up to a limit
  const hold = async () => {
    const stop = hovered || document.activeElement === allow || document.activeElement === deny;
    if (stop === (held !== undefined)) return;
    held = stop ? Math.max(0, until - Date.now()) : undefined;
    const answer: { until: number } | undefined = await chrome.runtime.sendMessage({ type: APPROVAL_HOLD, id, held: stop });
    if (answer && !stop) until = answer.until;
    tick();
  };
  card.addEventListener("pointerenter", () => ((hovered = true), void hold()));
  card.addEventListener("pointerleave", () => ((hovered = false), void hold()));
  document.addEventListener("focusin", () => void hold());
  document.addEventListener("focusout", () => void setTimeout(hold));
  tick();
  setInterval(tick, 100);

  // Not at once, so a click or key press meant for something else does not allow it.
  setTimeout(() => (allow.disabled = false), 1000);
  allow.addEventListener("click", (event) => event.isTrusted && void decide(true));
  deny.addEventListener("click", () => void decide(false));
  addEventListener("keydown", (event) => {
    if (!event.isTrusted) return;
    if (event.key === "Escape") void decide(false);
    if (event.key === "Tab") {
      event.preventDefault();
      const stops = [byId("preview"), allow, deny].filter((node) => !node.hidden && !(node as HTMLButtonElement).disabled);
      const at = stops.indexOf(document.activeElement as HTMLElement);
      stops[(at + (event.shiftKey ? -1 : 1) + stops.length) % stops.length]?.focus();
    }
    // a focused button takes Enter by itself; code is run only by its button
    if (event.key === "Enter" && ask && !(document.activeElement instanceof HTMLButtonElement)) {
      event.preventDefault();
      if (!event.repeat && !allow.disabled) void decide(true);
    }
  });

  await document.fonts.ready;
  await fit();
  addEventListener("resize", () => void fit());
}
