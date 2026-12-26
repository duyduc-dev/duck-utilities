// What a tab shows while DuckAI works on it ("Duck pond"): a banner with "Open chat" and "Stop", water
// along the bottom, and a pointer that goes where DuckAI acts, so the user sees what is being done.

// How long it stays after the last action, so a run of actions shows one steady picture.
const LINGER_MS = 4000;
// How long the action's tag stays after the action.
const TAG_MS = 2000;
// The time the pointer takes to travel; a click waits for it.
const MOVE_MS = 550;

export const STOP_MESSAGE = "duckai-stop";
export const OPEN_CHAT_MESSAGE = "duckai-open-chat";

interface View {
  label: string;
  /** Where the pointer is, in the page's viewport; unset until it has pointed at something. */
  x?: number;
  y?: number;
  /** Changes with every click, to start the ripple. */
  click: number;
  /** When the tag fades, in ms since 1970; unset while the action runs. */
  tagUntil?: number;
  /** When a hold ends, in ms since 1970. */
  until?: number;
  hidden: boolean;
}

interface Mark extends View {
  uses: number;
  timer?: ReturnType<typeof setTimeout>;
}

const marked = new Map<number, Mark>();
// Where the pointer was last, for an action with no target after the picture has gone.
const lastSpot = new Map<number, { x: number; y: number }>();

// Sent to the page, so it uses nothing from this file. It builds everything once and then only updates,
// so the animations run on and the pointer glides. The closed shadow root keeps it out of the page's
// text and element list, and safe from the page's styles.
const pageIndicator = (view: View | null, stopMessage: string, chatMessage: string, moveMs: number) => {
  const id = "duckai-indicator";
  const scope = window as any;
  if (!view) {
    clearInterval(scope.__duckai?.clock);
    clearTimeout(scope.__duckai?.fade);
    scope.__duckai = undefined;
    document.getElementById(id)?.remove();
    return;
  }

  if (!scope.__duckai?.host.isConnected) {
    clearInterval(scope.__duckai?.clock);
    document.getElementById(id)?.remove(); // left by an earlier copy of the extension

    const host = document.createElement("div");
    host.id = id;
    host.style.cssText = "all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483647";
    const root = host.attachShadow({ mode: "closed" });

    // built node by node: pages with Trusted Types refuse innerHTML
    const el = (parent: Node, tag: string, name: string, text = "") => {
      const node = document.createElement(tag);
      node.className = name;
      node.textContent = text;
      parent.appendChild(node);
      return node;
    };
    const svg = (parent: Node, tag: string, attributes: Record<string, string>) => {
      const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
      for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
      parent.appendChild(node);
      return node;
    };
    const duckShape = "M9 27C16 30 26 29 32.54 24.08A9 9 0 0 1 49.2 17.2L57 20Q59 21.5 57 23L49.2 24.8C54 29 55 38 47 44C41 49 27 49 20 44C15 41 12 33 9 27ZM43 17.4a1.7 1.7 0 1 0 0 3.4a1.7 1.7 0 1 0 0-3.4ZM22 36C28 32.5 36 33.5 38.5 39C32 40.5 26 40.5 22 36Z";

    el(root, "style", "", `
      *{box-sizing:border-box;margin:0;padding:0}
      .glow{position:absolute;inset:0;box-shadow:inset 0 0 0 3px rgba(14,165,233,.85),inset 0 0 36px 4px rgba(14,165,233,.3)}
      .water{position:absolute;left:0;right:0;bottom:0;height:46px;overflow:hidden}
      .water svg{position:absolute;left:0;bottom:0;width:200%;height:100%;animation:flow 7s linear infinite}
      .water svg+svg{animation-duration:4s;animation-direction:reverse;opacity:.6}
      .banner{position:absolute;top:0;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:14px;padding:8px 10px 9px 62px;background:#fff;color:#18181b;border:3px solid #18181b;border-top:0;border-radius:0 0 20px 20px;box-shadow:0 5px 0 #18181b;pointer-events:auto;white-space:nowrap;font:700 13px/1.25 system-ui,-apple-system,sans-serif;animation:drop .45s cubic-bezier(.2,1.4,.4,1)}
      .duck{position:absolute;left:-6px;top:2px;width:62px;height:62px;animation:bob 1.8s ease-in-out infinite}
      .left{display:block;font-weight:500;font-size:11px;color:#71717a}
      button{all:unset;cursor:pointer;height:30px;padding:0 12px;border:2px solid #18181b;border-radius:999px;font:700 12px/26px system-ui,sans-serif;text-align:center}
      button:focus-visible{outline:2px solid #0ea5e9;outline-offset:2px}
      .chat{background:#fde047}.stop{background:#ef4444;color:#fff}
      .pointer{position:absolute;left:0;top:0;transition:transform ${moveMs}ms cubic-bezier(.3,.8,.3,1)}
      .drift{animation:drift 3s ease-in-out infinite}
      .arrow{display:block;width:26px;height:26px;filter:drop-shadow(0 2px 3px rgba(0,0,0,.3))}
      .tag{position:absolute;left:20px;top:22px;white-space:nowrap;padding:4px 12px;background:#0369a1;color:#fff;border:2px solid #18181b;border-radius:999px;box-shadow:0 3px 0 #18181b;font:700 12px/1.3 system-ui,sans-serif;transition:opacity .35s}
      .tag.gone{opacity:0}
      .flip .tag{left:auto;right:4px}
      .up .tag{top:-28px}
      .ripple{position:absolute;left:-22px;top:-22px;width:44px;height:44px;border:3px solid #0ea5e9;border-radius:50%;opacity:0}
      .ripple.go{animation:ripple .7s ease-out 2}
      @keyframes flow{to{transform:translateX(-50%)}}
      @keyframes bob{0%,100%{transform:translateY(0) rotate(-6deg)}50%{transform:translateY(-4px) rotate(6deg)}}
      @keyframes drop{from{top:-90px}}
      @keyframes drift{50%{transform:translate(5px,-6px)}}
      @keyframes ripple{from{transform:scale(.2);opacity:1}to{transform:scale(1.6);opacity:0}}
      @media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
    `);

    el(root, "div", "glow");
    const water = el(root, "div", "water");
    for (const color of ["rgba(56,189,248,.5)", "rgba(2,132,199,.55)"]) {
      const wave = svg(water, "svg", { viewBox: "0 0 1600 90", preserveAspectRatio: "none" });
      svg(wave, "path", { fill: color, d: `M0 45 ${"q100 -30 200 0 t200 0 ".repeat(4)}V90H0Z` });
    }

    const banner = el(root, "div", "banner");
    banner.setAttribute("role", "status");
    const duck = svg(banner, "svg", { viewBox: "0 0 64 64", class: "duck", "aria-hidden": "true" });
    svg(duck, "path", { "fill-rule": "evenodd", d: duckShape, fill: "#facc15", stroke: "#18181b", "stroke-width": "2.5", "stroke-linejoin": "round" });
    const text = el(banner, "div", "", "DuckAI is working here");
    const left = el(text, "span", "left");
    const button = (name: string, label: string, type: string) => {
      const node = el(banner, "button", name, label);
      node.setAttribute("type", "button");
      node.addEventListener("click", (event) => {
        if (!event.isTrusted) return; // only the user, not a script of the page
        if (type === stopMessage) host.style.display = "none";
        void chrome.runtime.sendMessage({ type });
      });
    };
    button("chat", "Open chat", chatMessage);
    button("stop", "Stop", stopMessage);

    const pointer = el(root, "div", "pointer");
    const ripple = el(pointer, "div", "ripple");
    const drift = el(pointer, "div", "drift");
    const arrow = svg(drift, "svg", { viewBox: "0 0 24 24", class: "arrow", "aria-hidden": "true" });
    svg(arrow, "path", { d: "M3 2.5 21 10.2 13 13 10.2 21Z", fill: "#0ea5e9", stroke: "#fff", "stroke-width": "2", "stroke-linejoin": "round" });
    const tag = el(drift, "div", "tag");

    document.documentElement.append(host);
    scope.__duckai = { host, pointer, tag, ripple, left, click: view.click, until: 0 };
    scope.__duckai.clock = setInterval(() => {
      const state = scope.__duckai;
      state.left.textContent = state.until ? `Debugging: ${Math.max(0, Math.ceil((state.until - Date.now()) / 1000))}s left` : "";
    }, 250);
  }

  const state = scope.__duckai;
  state.host.style.visibility = view.hidden ? "hidden" : "visible";
  state.until = view.until ?? 0;
  if (!view.until) state.left.textContent = "";
  state.tag.textContent = view.label;
  clearTimeout(state.fade);
  const left = view.tagUntil === undefined ? undefined : view.tagUntil - Date.now();
  state.tag.classList.toggle("gone", left !== undefined && left <= 0);
  if (left !== undefined && left > 0) state.fade = setTimeout(() => state.tag.classList.add("gone"), left);
  const x = view.x ?? innerWidth / 2;
  const y = view.y ?? innerHeight / 2;
  state.pointer.classList.toggle("up", y > innerHeight - 90);
  state.pointer.classList.toggle("flip", x > innerWidth - 300);
  state.pointer.style.transform = `translate(${x}px, ${y}px)`;
  if (view.click !== state.click) {
    state.click = view.click;
    state.ripple.classList.remove("go");
    void state.ripple.offsetWidth; // restarts the animation
    state.ripple.classList.add("go");
  }
};

// Only cosmetic: a page scripts cannot run in just gets nothing.
function draw(tabId: number) {
  const mark = marked.get(tabId);
  const view: View | null = mark
    ? { label: mark.label, x: mark.x, y: mark.y, click: mark.click, tagUntil: mark.tagUntil, until: mark.until, hidden: mark.hidden }
    : null;
  return chrome.scripting
    .executeScript({ target: { tabId }, func: pageIndicator, args: [view, STOP_MESSAGE, OPEN_CHAT_MESSAGE, MOVE_MS], injectImmediately: true })
    .catch(() => {});
}

export async function start(tabId: number, label: string) {
  const mark = marked.get(tabId) ?? { uses: 0, label, click: 0, hidden: false, ...lastSpot.get(tabId) };
  clearTimeout(mark.timer);
  mark.uses++;
  mark.label = label;
  mark.tagUntil = undefined;
  marked.set(tabId, mark);
  await draw(tabId);
}

export function stop(tabId: number) {
  const mark = marked.get(tabId);
  if (!mark) return;
  mark.uses--;
  // A hold keeps the picture up without being an action, so the tag fades under it too.
  if (mark.uses > (mark.until ? 1 : 0)) return;
  mark.tagUntil = Date.now() + TAG_MS;
  void draw(tabId);
  if (mark.uses > 0) return;
  mark.timer = setTimeout(() => {
    marked.delete(tabId);
    void draw(tabId);
  }, LINGER_MS);
}

/** Moves the pointer there and waits until it has arrived. */
export async function point(tabId: number, x: number, y: number, label: string) {
  const mark = marked.get(tabId);
  if (!mark) return;
  Object.assign(mark, { x, y, label });
  lastSpot.set(tabId, { x, y });
  await draw(tabId);
  await new Promise((resolve) => setTimeout(resolve, MOVE_MS));
}

export function ripple(tabId: number) {
  const mark = marked.get(tabId);
  if (mark) mark.click++;
  return draw(tabId);
}

/** Shows the time left of a hold; `undefined` when it has ended. */
export function held(tabId: number, until: number | undefined) {
  const mark = marked.get(tabId);
  if (!mark) return;
  mark.until = until;
  void draw(tabId);
}

/** Removes it at once, whoever still uses it. */
export async function clear(tabId: number) {
  clearTimeout(marked.get(tabId)?.timer);
  marked.delete(tabId);
  await draw(tabId);
}

/** True while it is out of sight for a click or a screenshot. */
export const isHidden = (tabId: number) => marked.get(tabId)?.hidden === true;

/** Runs `job` with it out of sight, so it is not in a screenshot and the banner takes no click. */
export async function without<T>(tabId: number, job: () => Promise<T>) {
  const set = async (hidden: boolean) => {
    const mark = marked.get(tabId);
    if (!mark) return;
    mark.hidden = hidden;
    await draw(tabId);
  };
  await set(true);
  try {
    return await job();
  } finally {
    await set(false);
  }
}

chrome.tabs.onRemoved.addListener((tabId) => void lastSpot.delete(tabId));

// A new page does not have the picture of the old one.
chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.status && marked.has(tabId)) void draw(tabId);
});
