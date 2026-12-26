// Sent to the page: the frame, the strip, the control bar and the pointer. Design:
// docs/design/artboards/GlassRemoteTab and GlassRemoteStates.


export interface View {
  state: "working" | "needs_you" | "paused";
  minimised: boolean;
  /** The chip beside the pointer. */
  tag: string;
  /** The second text on the bar. */
  detail: string;
  /** Where the pointer is, in the page's viewport; unset until it has pointed at something. */
  x?: number;
  y?: number;
  /** The outline of the target, around x, y. */
  w?: number;
  h?: number;
  /** Changes with every click, to start the ripple. */
  click: number;
  /** When the tag fades, in ms since 1970; unset while the action runs. */
  tagUntil?: number;
  /** When a hold ends, in ms since 1970. */
  until?: number;
  hidden: boolean;
}

// Sent to the page, so it uses nothing from this file. It builds everything once and then only updates,
// so the animations run on and the pointer glides. The closed shadow root keeps it out of the page's
// text and element list, and safe from the page's styles. It lies over the page and moves nothing.
export const pageIndicator = (view: View | null, messages: { stop: string; chat: string; control: string }, moveMs: number) => {
  const id = "duckai-indicator";
  const scope = window as any;
  const remove = () => {
    clearInterval(scope.__duckai?.clock);
    clearTimeout(scope.__duckai?.fade);
    if (scope.__duckai) {
      removeEventListener("keydown", scope.__duckai.key, true);
      removeEventListener("scroll", scope.__duckai.scrolled, true);
    }
    scope.__duckai = undefined;
    document.getElementById(id)?.remove(); // also one left by an earlier copy of the extension
  };
  if (!view) return remove();

  if (!scope.__duckai?.host.isConnected) {
    remove();
    const host = document.createElement("div");
    host.id = id;
    // !important, so no rule of the page can hide or move it
    host.style.cssText = ["all:initial", "display:block", "position:fixed", "inset:0", "pointer-events:none", "z-index:2147483647"]
      .map((rule) => `${rule}!important`)
      .join(";");
    const root = host.attachShadow({ mode: "closed" });

    // built node by node: pages with Trusted Types refuse innerHTML
    const el = (parent: Node, tag: string, name: string, text = "") => {
      const node = document.createElement(tag);
      node.className = name;
      node.textContent = text;
      parent.appendChild(node);
      return node;
    };
    const svg = (parent: Node, size: number, paths: Record<string, string>[]) => {
      const ns = "http://www.w3.org/2000/svg";
      const node = document.createElementNS(ns, "svg");
      for (const [key, value] of Object.entries({ viewBox: "0 0 24 24", width: String(size), height: String(size), "aria-hidden": "true" })) {
        node.setAttribute(key, value);
      }
      for (const attributes of paths) {
        const path = document.createElementNS(ns, "path");
        for (const [key, value] of Object.entries(attributes)) path.setAttribute(key, value);
        node.appendChild(path);
      }
      parent.appendChild(node);
      return node;
    };
    const line = { fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round" };

    el(root, "style", "", `
      *{box-sizing:border-box;margin:0;padding:0}
      .frame{position:absolute;inset:0;box-shadow:inset 0 0 0 4px #14161a,inset 0 0 40px rgba(20,22,26,.12)}
      .strip{position:absolute;left:0;right:0;top:0;height:30px;background:#14161a;color:#fff;display:flex;align-items:center;gap:10px;padding:0 14px;font:500 12px/30px Inter,ui-sans-serif,system-ui,sans-serif;white-space:nowrap;overflow:hidden}
      .live{width:7px;height:7px;border-radius:50%;background:#4cc38a;flex:none}
      .space{flex:1}
      .esc{color:rgba(255,255,255,.7)}
      .dock{position:absolute;left:0;right:0;bottom:24px;display:flex;justify-content:center}
      .bar{width:max-content;min-width:min(560px,calc(100vw - 24px));max-width:min(720px,calc(100vw - 24px));height:46px;border-radius:23px;background:rgba(255,255,255,.72);backdrop-filter:blur(16px) saturate(1.1);border:1px solid rgba(20,22,26,.08);box-shadow:inset 0 1px 0 rgba(255,255,255,.9),0 10px 30px rgba(20,30,50,.18);display:flex;align-items:center;gap:10px;padding:0 8px 0 10px;color:#14161a;pointer-events:auto;white-space:nowrap;font:500 13px/1.3 Inter,ui-sans-serif,system-ui,sans-serif;}
      button{all:unset;box-sizing:border-box;cursor:pointer;flex:none;display:inline-flex;align-items:center;justify-content:center;gap:6px;height:30px;padding:0 12px;border-radius:15px;background:rgba(20,22,26,.06);color:#14161a;font:500 12px/1 Inter,ui-sans-serif,system-ui,sans-serif}
      button:hover{background:rgba(20,22,26,.11)}
      button:focus-visible{outline:2px solid #14161a;outline-offset:2px}
      .stop,.chat,.duck{background:#14161a;color:#fff}
      .stop:hover,.chat:hover,.duck:hover{background:#2c3038}
      .duck{width:26px;height:26px;padding:0;border-radius:50%}
      .bang{flex:none;width:26px;height:26px;border-radius:50%;background:rgba(245,158,11,.2);color:#b45309;display:inline-flex;align-items:center;justify-content:center;font-size:14px;font-weight:600}
      .title{flex:none}
      .detail{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;font-size:12px;font-weight:400;color:#5f6064}
      .name{font-size:12px}
      .dot{width:7px;height:7px;border-radius:50%;background:#0f7a52;flex:none}
      .bang,.resume,.chat,.name,.dot{display:none}
      .paused .pause{display:none}
      .paused .resume{display:inline-flex}
      .paused .dot{background:#b45309}
      .needs_you .duck,.needs_you .pause,.needs_you .take,.needs_you .stop{display:none}
      .needs_you .bang,.needs_you .chat{display:inline-flex}
      .bar.needs_you{background:rgba(255,255,255,.97);border:1.5px solid rgba(20,22,26,.85);box-shadow:inset 0 0 0 1px rgba(255,255,255,.9),0 0 0 4px rgba(245,158,11,.35),0 18px 50px rgba(0,0,0,.28)}
      .bar.min{width:140px;min-width:0;cursor:pointer}
      .min .title,.min .detail,.min .pause,.min .resume,.min .take,.min .stop{display:none}
      .min .name,.min .dot{display:block}
      .outline{position:absolute;border:3px solid rgba(20,22,26,.85);border-radius:6px;transition:opacity .24s}
      .pointer{position:absolute;left:0;top:0;font-family:Inter,ui-sans-serif,system-ui,sans-serif;transition:transform ${moveMs}ms cubic-bezier(.3,.8,.3,1)}
      .arrow{position:absolute;left:-4px;top:-3px;filter:drop-shadow(0 2px 3px rgba(0,0,0,.3))}
      .tag{position:absolute;left:22px;top:18px;white-space:nowrap;height:26px;line-height:26px;padding:0 11px;border-radius:13px;background:#14161a;color:#fff;font-size:12px;font-weight:500;box-shadow:0 4px 12px rgba(0,0,0,.25);transition:opacity .24s}
      .gone{opacity:0}
      .flip .tag{left:auto;right:4px}
      .up .tag{top:-30px}
      .ripple{position:absolute;left:-20px;top:-20px;width:40px;height:40px;border:2px solid #14161a;box-shadow:0 0 0 2px rgba(255,255,255,.8);border-radius:50%;opacity:0}
      .ripple.go{animation:ripple .7s ease-out 2}
      @keyframes ripple{from{transform:scale(.2);opacity:1}to{transform:scale(1.5);opacity:0}}
      @supports not (backdrop-filter:blur(1px)){.bar{background:#fff}}
      @media (prefers-reduced-transparency:reduce){.bar{background:#fff;backdrop-filter:none}}
      @media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
    `);

    const outline = el(root, "div", "outline gone");
    const pointer = el(root, "div", "pointer");
    const ripple = el(pointer, "div", "ripple");
    svg(pointer, 24, [{ d: "M4 3l16 7-7 2.5L10 20z", fill: "#14161a", stroke: "#fff", "stroke-width": "1.6", "stroke-linejoin": "round" }])
      .setAttribute("class", "arrow");
    const tag = el(pointer, "div", "tag");

    el(root, "div", "frame");
    const strip = el(root, "div", "strip");
    el(strip, "span", "live");
    el(strip, "span", "", "DuckAI is controlling this tab");
    el(strip, "span", "space");
    el(strip, "span", "esc", "Esc to stop");

    const bar = el(el(root, "div", "dock"), "div", "bar");
    bar.setAttribute("role", "toolbar");
    bar.setAttribute("aria-label", "DuckAI");
    const send = (type: string, what?: string) => {
      if (type === messages.stop || what === "take_over") host.style.setProperty("display", "none", "important");
      void chrome.runtime.sendMessage({ type, what });
    };
    const button = (name: string, label: string, run: () => void) => {
      const node = el(bar, "button", name, label);
      node.setAttribute("type", "button");
      // the focus stays in the page's field
      node.addEventListener("mousedown", (event) => event.preventDefault());
      node.addEventListener("click", (event) => {
        event.stopPropagation();
        if (event.isTrusted) run(); // only the user, not a script of the page
      });
      return node;
    };
    const minimise = (on: boolean) => {
      bar.classList.toggle("min", on);
      send(messages.control, on ? "minimise" : "expand");
    };
    const duck = button("duck", "", () => minimise(!bar.classList.contains("min")));
    duck.setAttribute("aria-label", "Show or hide the DuckAI controls");
    svg(duck, 16, [{ fill: "currentColor", "fill-rule": "evenodd", d: "M15.5 4.5a3.5 3.5 0 0 0-3.4 4.3c-3.8.4-6.6 3.2-6.6 6.7 0 3 2.2 5 5.3 5h5.7c3 0 5-2 5-4.6 0-2-1.2-3.6-3-4.2.2-.4.3-.8.3-1.2 0-1.9-1.4-3-3.3-3zm1.3 2.4a.8.8 0 1 1 0 1.6.8.8 0 0 1 0-1.6z" }]);
    el(bar, "span", "bang", "!");
    const title = el(bar, "span", "title");
    title.setAttribute("role", "status");
    el(bar, "span", "name", "DuckAI");
    el(bar, "span", "dot");
    const detail = el(bar, "span", "detail");
    const icon = (node: Node, d: string, extra: Record<string, string> = {}) => {
      const picture = svg(node, 14, [{ ...line, ...extra, d }]);
      node.insertBefore(picture, node.firstChild);
    };
    icon(button("pause", "Pause", () => send(messages.control, "pause")), "M8 5v14M16 5v14");
    icon(button("resume", "Resume", () => send(messages.control, "resume")), "M7 5l12 7-12 7z");
    icon(button("take", "Take over", () => send(messages.control, "take_over")), "M8 12V6a1.5 1.5 0 0 1 3 0v5M11 11V4.5a1.5 1.5 0 0 1 3 0V11M14 11V6a1.5 1.5 0 0 1 3 0v8c0 4-2 6-6 6-3 0-4-1.5-6-4l-1.5-2.5a1.5 1.5 0 0 1 2.4-1.8L8 14");
    icon(button("stop", "Stop", () => send(messages.stop)), "M8 6h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z", { fill: "currentColor" });
    icon(button("chat", "Open chat", () => send(messages.chat)), "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z");
    bar.addEventListener("click", (event) => event.isTrusted && bar.classList.contains("min") && minimise(false));

    // Esc is Stop, as long as this is on the page and not out of the way of DuckAI's own key press.
    const key = (event: KeyboardEvent) => {
      // while DuckAI asks, Esc is "Don't allow"
      if (event.key !== "Escape" || !event.isTrusted || event.repeat || scope.__duckai?.hidden !== false || scope.__duckaiConfirm) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      send(messages.stop);
    };
    // the outline is where the target was; after a scroll it is not
    const scrolled = () => outline.classList.add("gone");
    addEventListener("keydown", key, true);
    addEventListener("scroll", scrolled, true);

    document.documentElement.append(host);
    scope.__duckai = { host, bar, title, detail, pointer, tag, ripple, outline, key, scrolled, click: view.click, spot: "", until: 0, text: "" };
    scope.__duckai.clock = setInterval(() => {
      const state = scope.__duckai;
      const left = state.until ? `Debugging: ${Math.max(0, Math.ceil((state.until - Date.now()) / 1000))}s left` : "";
      state.detail.textContent = [state.text, left].filter(Boolean).join(" · ");
    }, 250);
  }

  const state = scope.__duckai;
  state.hidden = view.hidden;
  state.host.style.setProperty("display", "block", "important");
  state.host.style.setProperty("visibility", view.hidden ? "hidden" : "visible", "important");
  state.until = view.until ?? 0;
  const min = view.minimised && view.state !== "needs_you";
  state.bar.className = `bar ${view.state}${min ? " min" : ""}`;
  state.title.textContent = view.state === "paused" ? "Paused" : view.state === "needs_you" ? "Waiting for your OK" : "DuckAI is working";
  state.text = view.detail;
  state.detail.textContent = view.detail;
  state.tag.textContent = `DuckAI · ${view.tag}`;

  const x = view.x ?? innerWidth / 2;
  const y = view.y ?? innerHeight / 2;
  state.pointer.classList.toggle("up", y > innerHeight - 140);
  state.pointer.classList.toggle("flip", x > innerWidth - 220);
  state.pointer.style.transform = `translate(${x}px, ${y}px)`;

  clearTimeout(state.fade);
  const left = view.tagUntil === undefined ? undefined : view.tagUntil - Date.now();
  const faded = left !== undefined && left <= 0;
  state.tag.classList.toggle("gone", faded);
  const spot = view.w ? `${x},${y},${view.w},${view.h}` : "";
  if (spot !== state.spot) {
    state.spot = spot;
    if (spot) {
      Object.assign(state.outline.style, { left: `${x - view.w! / 2 - 3}px`, top: `${y - view.h! / 2 - 3}px`, width: `${view.w! + 6}px`, height: `${view.h! + 6}px` });
      state.outline.classList.remove("gone");
    }
  }
  if (!spot || faded) state.outline.classList.add("gone");
  if (left !== undefined && left > 0) {
    state.fade = setTimeout(() => {
      state.tag.classList.add("gone");
      state.outline.classList.add("gone");
    }, left);
  }

  if (view.click !== state.click) {
    state.click = view.click;
    state.ripple.classList.remove("go");
    void state.ripple.offsetWidth; // restarts the animation
    state.ripple.classList.add("go");
  }
};
