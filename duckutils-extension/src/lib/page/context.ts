// Sent to the page: what a step is about, for the question to the user.

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PageContext {
  /** Where the target is, so the question does not cover it. */
  rect?: Rect;
  /** What is in the text field the step would send. */
  text?: string;
  where?: string;
}

/**
 * Sent to the page: what the step is about. `index` is in the last list; `null` is the focused element.
 * Secret fields are never read.
 */
export const pageContext = (index: number | null): PageContext => {
  let target: any = index === null ? document.activeElement : (window as any).__duckElements?.[index];
  while (index === null) {
    const inner = target?.shadowRoot?.activeElement ?? (target?.tagName === "IFRAME" ? target.contentDocument?.activeElement : null);
    if (!inner) break;
    target = inner;
  }
  if (!target?.isConnected) return {};
  // so the user can see what is asked about
  const seen = target.getBoundingClientRect();
  if (index !== null && (seen.bottom < 0 || seen.top > innerHeight)) target.scrollIntoView({ block: "center", inline: "center" });

  const fields = 'textarea, input, [contenteditable=""], [contenteditable=true], [contenteditable=plaintext-only], [role=textbox]';
  const isField = (node: any) =>
    node.matches(fields) && (node.tagName !== "INPUT" || /^(text|email|search|tel|url)$/.test(node.type));
  const secret = (node: any) => node.type === "password" || /password|cc-|one-time-code/.test(node.getAttribute("autocomplete") ?? "");
  const value = (node: any): string => ((node.tagName === "INPUT" || node.tagName === "TEXTAREA" ? node.value : node.innerText) ?? "").trim();
  const up = (node: any): any => node.parentElement ?? node.getRootNode().host ?? null;
  const tidy = (text: string | null | undefined) => (text ?? "").trim().replace(/\s+/g, " ");
  const top = (node: any) => node === node.ownerDocument.body || node === node.ownerDocument.documentElement;

  // the text field itself, or the nearest one in the same form or dialog
  let composer: any = isField(target) && !secret(target) && value(target) ? target : undefined;
  for (let node = target, depth = 0; !composer && node && depth < 8 && !top(node); node = up(node), depth++) {
    const found = [...node.querySelectorAll(fields)].filter((field: any) => isField(field) && !secret(field) && value(field));
    composer = found.find((field: any) => field.tagName === "TEXTAREA" || field.isContentEditable) ?? found[0];
    if (node.matches("form, dialog, [role=dialog]")) break;
  }

  // a dialog's or a section's name, such as "Message San Tram"
  let where = "";
  for (let node = up(composer ?? target), depth = 0; !where && node && depth < 12 && !top(node); node = up(node), depth++) {
    const root = node.getRootNode();
    const labelled = tidy(node.getAttribute("aria-labelledby")?.split(" ").map((id: string) => root.getElementById?.(id)?.innerText ?? "").join(" "));
    where = tidy(node.getAttribute("aria-label")) || labelled;
    if (!where && node.matches("dialog, [role=dialog], section, article, form")) {
      where = tidy(node.querySelector("h1, h2, h3, h4, header, [role=heading]")?.innerText);
    }
  }

  const box = target.getBoundingClientRect();
  const rect = { x: box.x, y: box.y, width: box.width, height: box.height };
  for (let frame = target.ownerDocument.defaultView?.frameElement; frame; frame = frame.ownerDocument.defaultView?.frameElement) {
    const outer = frame.getBoundingClientRect();
    rect.x += outer.x + frame.clientLeft;
    rect.y += outer.y + frame.clientTop;
  }
  return { rect, text: composer ? value(composer).slice(0, 1000) : undefined, where: where.slice(0, 200) || undefined };
};
