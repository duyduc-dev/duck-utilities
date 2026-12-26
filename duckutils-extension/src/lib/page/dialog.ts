// The question DuckAI asks on the page it is working on: "Allow once" or "Don't allow".

import type { Ask } from "../ask.ts";
import type { Rect } from "./context.ts";

/** "unanswered": it timed out, was taken away or the page moved on; the user did not say no. */
export type Answer = "allowed" | "denied" | "unanswered";

interface Timing {
  ms: number;
  /** Hovering or a focused button stops the countdown, but never past this. */
  most: number;
  /** Asked from the chat too: running out is not a no, the chat still waits. */
  inChat: boolean;
}

// Sent to the page, so it uses nothing from this file. Chrome waits for the promise it returns.
// The closed shadow root and `isTrusted` keep the page's scripts from answering for the user.
export const pageConfirm = (ask: Ask, timing: Timing, target: Rect | null) =>
  new Promise<Answer>((resolve) => {
    const scope = window as any;
    scope.__duckaiConfirm?.("unanswered");
    document.getElementById("duckai-toast")?.remove();

    const make = (id: string) => {
      const host = document.createElement("div");
      host.id = id;
      host.style.cssText = ["all:initial", "display:block", "position:fixed", "inset:0", "pointer-events:none", "z-index:2147483647"]
        .map((rule) => `${rule}!important`)
        .join(";");
      return { host, root: host.attachShadow({ mode: "closed" }) };
    };
    const el = (parent: Node, tag: string, name: string, text = "") => {
      const node = document.createElement(tag);
      node.className = name;
      node.textContent = text;
      parent.appendChild(node);
      return node;
    };
    const font = "Inter,ui-sans-serif,system-ui,sans-serif";

    const { host, root } = make("duckai-question");
    el(root, "style", "", `
      *{box-sizing:border-box;margin:0;padding:0}
      .box{position:absolute;width:min(440px,calc(100vw - 24px));max-height:calc(100vh - 24px);overflow:auto;display:flex;flex-direction:column;gap:12px;padding:18px 20px 16px;background:rgba(255,255,255,.97);backdrop-filter:blur(16px) saturate(1.1);color:#14161a;border:1.5px solid rgba(20,22,26,.85);border-radius:24px;box-shadow:inset 0 0 0 1px rgba(255,255,255,.9),0 0 0 4px rgba(245,158,11,.35),0 18px 50px rgba(0,0,0,.28);pointer-events:auto;font:400 13px/1.5 ${font};text-align:left;animation:pop .24s cubic-bezier(.2,.8,.2,1);outline:none}
      .head{display:flex;align-items:center;gap:12px}
      .warn{flex:none;width:34px;height:34px;border-radius:50%;background:rgba(245,158,11,.18);color:#b45309;display:flex;align-items:center;justify-content:center}
      .title{font-weight:600;font-size:16px;line-height:1.35;overflow-wrap:anywhere}
      .why{overflow-wrap:anywhere}
      .context{display:flex;flex-direction:column;gap:6px;padding:12px 14px;background:#f1f2f4;border:1px solid rgba(20,22,26,.1);border-radius:16px}
      .line{display:flex;align-items:center;gap:8px;min-width:0}
      .chip{flex:none;max-width:60%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:3px 12px;border-radius:14px;background:#fff;border:1px solid rgba(20,22,26,.35);font-weight:500}
      .site,.label{font-size:12px;color:#5f6064}
      .site{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .text{max-height:96px;overflow:auto;font-size:14px;white-space:pre-wrap;overflow-wrap:anywhere}
      .row{display:flex;flex-wrap:wrap;gap:8px}
      button{all:unset;box-sizing:border-box;cursor:pointer;display:inline-flex;align-items:center;gap:8px;height:38px;padding:0 10px 0 20px;border-radius:19px;background:#fff;border:1px solid rgba(20,22,26,.25);color:#14161a;font:500 13px/1 ${font}}
      button:focus-visible{outline:2px solid #14161a;outline-offset:2px}
      .allow{background:#14161a;border-color:#14161a;color:#fff}
      kbd{font:500 11px/18px ${font};padding:0 7px;border-radius:9px;background:rgba(20,22,26,.08)}
      .allow kbd{background:rgba(255,255,255,.2)}
      .left{font-size:12px;color:#5f6064}
      .track{height:3px;border-radius:2px;background:rgba(20,22,26,.1);overflow:hidden;margin-top:-6px}
      .fill{height:100%;background:#b45309;transition:width .1s linear}
      @keyframes pop{from{opacity:0;transform:translateY(8px)}}
      @supports not (backdrop-filter:blur(1px)){.box{background:#fff}}
      @media (prefers-reduced-transparency:reduce){.box{background:#fff;backdrop-filter:none}}
      @media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
    `);

    const box = el(root, "div", "box");
    for (const [name, value] of Object.entries({ role: "alertdialog", "aria-modal": "true", "aria-labelledby": "t", "aria-describedby": "d", tabindex: "-1" })) {
      box.setAttribute(name, value);
    }
    const head = el(box, "div", "head");
    const warn = el(head, "span", "warn");
    const ns = "http://www.w3.org/2000/svg";
    const icon = document.createElementNS(ns, "svg");
    for (const [name, value] of Object.entries({ viewBox: "0 0 24 24", width: "18", height: "18", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) {
      icon.setAttribute(name, value);
    }
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", "M12 3l10 18H2zM12 10v5M12 18h.01");
    icon.appendChild(path);
    warn.appendChild(icon);
    el(head, "h2", "title", ask.title).id = "t";

    const body = el(box, "div", "body");
    body.id = "d";
    body.style.cssText = "display:flex;flex-direction:column;gap:10px";
    if (ask.why) el(body, "p", "why", `Why: ${ask.why}`);
    const context = el(body, "div", "context");
    const line = el(context, "div", "line");
    if (ask.chip) el(line, "span", "chip", ask.chip);
    el(line, "span", "site", [ask.host, ask.pageTitle].filter(Boolean).join(" · "));
    if (ask.where) el(context, "div", "label", `In: ${ask.where}`);
    if (ask.text) {
      el(context, "div", "label", ask.textLabel ?? "Text");
      el(context, "div", "text", ask.text);
    }

    const row = el(box, "div", "row");
    const button = (name: string, label: string, key: string) => {
      const node = el(row, "button", name, label);
      node.setAttribute("type", "button");
      el(node, "kbd", "", key);
      return node;
    };
    const allow = button("allow", "Allow once", "Enter");
    const deny = button("deny", "Don’t allow", "Esc");
    const left = el(box, "div", "left");
    const fill = el(el(box, "div", "track"), "div", "fill");

    // where the keyboard goes back to afterwards: a "press" acts on it
    let previous = document.activeElement as any;
    while (previous?.shadowRoot?.activeElement) previous = previous.shadowRoot.activeElement;

    const shown = Date.now();
    let remaining = timing.ms;
    let last = shown;
    let hovered = false;
    let clickedOutside = 0;
    let decided: Answer | undefined;

    const toast = () => {
      const note = make("duckai-toast");
      const bubble = el(note.root, "div", "", `Declined: DuckAI did not ${ask.verb}`);
      bubble.setAttribute("role", "status");
      bubble.style.cssText = `position:absolute;left:50%;bottom:82px;transform:translateX(-50%);max-width:calc(100vw - 24px);padding:9px 16px;border-radius:19px;background:#14161a;color:#fff;border:1px solid rgba(255,255,255,.35);box-shadow:0 8px 24px rgba(0,0,0,.28);font:500 13px/1.4 ${font};text-align:center`;
      document.documentElement.append(note.host);
      setTimeout(() => note.host.remove(), 3500);
    };

    const finish = (answer: Answer, timedOut = false) => {
      clearInterval(clock);
      for (const [type, listener] of listeners) removeEventListener(type, listener, true);
      const held = document.activeElement === host;
      host.remove();
      if (held) previous?.focus?.({ preventScroll: true });
      scope.__duckaiConfirm = undefined;
      if (answer === "denied" || (timedOut && !timing.inChat)) toast();
      resolve(answer);
    };

    // Enter and Esc decide when the key comes up, so the page never gets the other half of the press.
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.isTrusted) return;
      const inside = document.activeElement === host;
      const swallow = () => {
        event.preventDefault();
        event.stopImmediatePropagation();
      };
      if (event.key === "Escape") {
        swallow();
        decided = "denied";
      } else if (event.key === "Tab") {
        swallow();
        (root.activeElement === allow ? deny : allow).focus();
      } else if (inside && event.key === "Enter") {
        swallow();
        // not at once, so a key press meant for the page does not allow it
        if (root.activeElement === deny) decided = "denied";
        else if (!event.repeat && Date.now() - shown > 1000) decided = "allowed";
      } else if (inside) event.stopImmediatePropagation(); // keeps the site's shortcuts quiet
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (!event.isTrusted) return;
      // the page does not get the release of a key pressed here either
      if (document.activeElement === host) event.stopImmediatePropagation();
      if (!decided || (event.key !== "Enter" && event.key !== "Escape")) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      finish(decided);
    };
    // the focus stays here unless the user clicks elsewhere; then Enter no longer allows
    const onPointerDown = (event: Event) => {
      if (event.target !== host) clickedOutside = Date.now();
    };
    const onFocus = (event: Event) => {
      if (event.target !== host && Date.now() - clickedOutside > 500) box.focus({ preventScroll: true });
    };
    const listeners: [string, (event: any) => void][] = [
      ["keydown", onKeyDown],
      ["keyup", onKeyUp],
      ["pointerdown", onPointerDown],
      ["focusin", onFocus],
    ];
    for (const [type, listener] of listeners) addEventListener(type, listener, true);

    for (const [node, answer] of [[allow, "allowed"], [deny, "denied"]] as const) {
      node.addEventListener("click", (event) => {
        // not at once, so a click meant for the page does not allow it
        if (event.isTrusted && (answer === "denied" || Date.now() - shown > 600)) finish(answer);
      });
    }
    box.addEventListener("pointerenter", () => (hovered = true));
    box.addEventListener("pointerleave", () => (hovered = false));

    let clock: ReturnType<typeof setInterval> | undefined;
    const tick = () => {
      const now = Date.now();
      const paused = hovered || root.activeElement === allow || root.activeElement === deny;
      if (!paused) remaining -= now - last;
      last = now;
      const rest = Math.min(remaining, shown + timing.most - now);
      const seconds = Math.max(0, Math.ceil(rest / 1000));
      const words = timing.inChat ? `Closes in ${seconds} s. You can also answer in the chat.` : `Auto-declines in ${seconds} s`;
      left.textContent = paused ? `${words} (paused)` : words;
      fill.style.width = `${Math.max(0, (rest / timing.ms) * 100)}%`;
      if (rest <= 0 || !host.isConnected) finish("unanswered", rest <= 0);
    };

    scope.__duckaiConfirm = finish;
    document.documentElement.append(host);

    tick(); // the countdown line counts towards the height
    // bottom centre above the control bar; elsewhere if it would cover the target
    const { offsetWidth: width, offsetHeight: height } = box;
    const centre = (innerWidth - width) / 2;
    const low = Math.max(12, innerHeight - height - 84);
    const spots = [[centre, low], [centre, 42], [innerWidth - width - 16, low], [16, low], [innerWidth - width - 16, 42], [16, 42]];
    const covers = ([x, y]: number[]) =>
      !!target && x! < target.x + target.width + 8 && x! + width > target.x - 8 && y! < target.y + target.height + 8 && y! + height > target.y - 8;
    const [x, y] = spots.find((spot) => !covers(spot)) ?? spots[0]!;
    box.style.left = `${x}px`;
    box.style.top = `${y}px`;
    box.focus({ preventScroll: true });

    clock = setInterval(tick, 100);
  });
