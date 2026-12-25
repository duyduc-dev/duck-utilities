// The approval window, for what cannot be asked on the page. Everything shown is set as text, never as markup.
import { CAN_RUN } from "../lib/build.ts";
import { APPROVAL_DECIDE, APPROVAL_GET } from "../lib/protocol.ts";
import type { PendingScript } from "../lib/protocol.ts";

const id = new URLSearchParams(location.search).get("id");
const byId = (name: string) => document.getElementById(name)!;
const allow = byId("allow") as HTMLButtonElement;

const decide = async (allowed: boolean) => {
  await chrome.runtime.sendMessage({ type: APPROVAL_DECIDE, id, allowed });
  window.close();
};

const pending: PendingScript | undefined = await chrome.runtime.sendMessage({ type: APPROVAL_GET, id });
if (!pending) window.close();
else {
  if (pending.question) document.querySelector("h1")!.textContent = pending.question;
  else if (CAN_RUN) {
    document.querySelector("h1")!.textContent = "DuckAI wants to run code on this page";
    const warn = document.querySelector<HTMLElement>(".warn")!;
    warn.textContent = "The code can do anything you can do on this site, such as send messages or change your account. Deny it if you do not understand it.";
    warn.hidden = false;
    allow.textContent = "Run it";
  }
  byId("page").textContent = `${pending.title} — ${pending.url}`;
  // Control and direction characters can make code look like something else: show them as escapes.
  byId("code").textContent = pending.code.replace(
    /[^\P{C}\n\t]/gu,
    (char) => `\\u{${char.codePointAt(0)!.toString(16)}}`,
  );
  const tick = () => (byId("left").textContent = `Denied in ${Math.max(0, Math.ceil((pending.until - Date.now()) / 1000))}s`);
  tick();
  setInterval(tick, 250);
  // Not at once, so a click or key press meant for something else does not allow it.
  setTimeout(() => (allow.disabled = false), 1000);
  allow.addEventListener("click", (event) => event.isTrusted && void decide(true));
  byId("deny").addEventListener("click", () => void decide(false));
}
