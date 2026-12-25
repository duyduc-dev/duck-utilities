// The question DuckAI asks on the page it is working on: "Allow" or "Deny".

/** "unanswered": it timed out, was taken away or the page moved on; the user did not say no. */
export type Answer = "allowed" | "denied" | "unanswered";

// Sent to the page, so it uses nothing from this file. Chrome waits for the promise it returns.
// The closed shadow root and `isTrusted` keep the page's scripts from answering for the user.
const pageConfirm = (question: string, detail: string, ms: number) =>
  new Promise<Answer>((resolve) => {
    const scope = window as any;
    scope.__duckaiConfirm?.("unanswered");
    const host = document.createElement("div");
    host.style.cssText = "all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483647";
    const root = host.attachShadow({ mode: "closed" });
    const el = (parent: Node, tag: string, name: string, text = "") => {
      const node = document.createElement(tag);
      node.className = name;
      node.textContent = text;
      parent.appendChild(node);
      return node;
    };
    el(root, "style", "", `
      *{box-sizing:border-box;margin:0;padding:0}
      .box{position:absolute;left:50%;top:96px;transform:translateX(-50%);width:min(420px,calc(100vw - 32px));display:grid;gap:10px;padding:16px;background:#fff;color:#18181b;border:3px solid #18181b;border-radius:20px;box-shadow:0 6px 0 #18181b,0 24px 60px -12px rgba(0,0,0,.45);pointer-events:auto;font:500 13px/1.45 system-ui,-apple-system,sans-serif;animation:pop .35s cubic-bezier(.2,1.4,.4,1)}
      .title{font-weight:700;font-size:15px}
      .detail{max-height:120px;overflow:auto;padding:8px 10px;background:#f4f4f5;border-radius:10px;overflow-wrap:anywhere;white-space:pre-wrap}
      .row{display:flex;align-items:center;justify-content:flex-end;gap:8px}
      .left{margin-right:auto;font-size:11px;color:#71717a}
      button{all:unset;cursor:pointer;padding:8px 18px;border:2px solid #18181b;border-radius:999px;font:700 13px/1 system-ui,sans-serif}
      .allow{background:#fde047}
      @keyframes pop{from{opacity:0;transform:translate(-50%,-16px) scale(.94)}}
      @media (prefers-reduced-motion:reduce){*{animation:none!important}}
    `);
    const box = el(root, "div", "box");
    box.setAttribute("role", "alertdialog");
    el(box, "div", "title", question);
    el(box, "div", "detail", detail);
    const row = el(box, "div", "row");
    const left = el(row, "span", "left");

    const end = Date.now() + ms;
    const shown = Date.now();
    const finish = (answer: Answer) => {
      clearInterval(clock);
      host.remove();
      scope.__duckaiConfirm = undefined;
      resolve(answer);
    };
    const tick = () => {
      const seconds = Math.ceil((end - Date.now()) / 1000);
      left.textContent = `Denied in ${seconds}s`;
      if (seconds <= 0 || !host.isConnected) finish("unanswered");
    };
    for (const [name, label, allowed] of [["deny", "Deny", false], ["allow", "Allow", true]] as const) {
      const button = el(row, "button", name, label);
      button.setAttribute("type", "button");
      // the focus stays where it was, so a key press that follows still reaches its field
      button.addEventListener("mousedown", (event) => event.preventDefault());
      button.addEventListener("click", (event) => {
        // not at once, so a click meant for the page does not allow it
        if (event.isTrusted && (!allowed || Date.now() - shown > 600)) finish(allowed ? "allowed" : "denied");
      });
    }
    scope.__duckaiConfirm = finish;
    document.documentElement.append(host);
    const clock = setInterval(tick, 250);
    tick();
  });

/** What the user answered; undefined when this page cannot show the question. */
export async function askOnPage(tabId: number, question: string, detail: string, ms: number) {
  try {
    const [frame] = await chrome.scripting.executeScript({ target: { tabId }, func: pageConfirm, args: [question, detail, ms] });
    return frame?.result ?? "unanswered";
  } catch {
    // a page that moved on while asking gave no answer; one that scripts cannot run in cannot ask
    const tab = await chrome.tabs.get(tabId).catch(() => undefined);
    return /^https?:/.test(tab?.url ?? "") ? "unanswered" : undefined;
  }
}

/** Takes the question away, unanswered. */
export const dismissOnPage = (tabId: number) =>
  chrome.scripting.executeScript({ target: { tabId }, func: () => (window as any).__duckaiConfirm?.("unanswered") }).catch(() => {});
