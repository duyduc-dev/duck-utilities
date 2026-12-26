// Sent to the page: what is on it that can be used.


export interface PageElement {
  tag: string;
  label: string;
  /** False for a text field that is there but transparent or without size. */
  visible: boolean;
  inViewport: boolean;
  /** Text can be typed into it. */
  editable: boolean;
}

// Sent to the page (as source text by the debugger path, by chrome.scripting otherwise), so it uses
// nothing from this file. Field values are not read, so typed passwords stay in the page. It looks
// inside open shadow roots and same-origin frames. With a query it keeps only matching elements, best
// match first; "click" counts in the returned list.
export const pageList = (query: string): PageElement[] => {
  const selector =
    'a[href], button, input:not([type=hidden]), textarea, select, [role=button], [role=menuitem], [role=tab], [role=textbox], [role=searchbox], [role=combobox], [contenteditable=""], [contenteditable=true], [contenteditable=plaintext-only]';
  const LIMIT = 100;
  const tidy = (text: string | null | undefined) => (text ?? "").trim().replace(/\s+/g, " ");
  // case- and accent-insensitive; "đ" has no decomposed form
  const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/đ/g, "d");
  const wanted = fold(tidy(query));

  const candidates: { element: HTMLElement; hidden: boolean }[] = [];
  const walk = (root: Document | ShadowRoot, hidden: boolean) => {
    for (const element of root.querySelectorAll<HTMLElement>("*")) {
      if (element.matches(selector)) candidates.push({ element, hidden });
      if (element.shadowRoot) walk(element.shadowRoot, hidden);
      if (element.tagName === "IFRAME") {
        let inner: Document | null = null;
        try {
          inner = (element as HTMLIFrameElement).contentDocument;
        } catch {
          /* another origin */
        }
        if (inner) walk(inner, hidden || !element.checkVisibility({ visibilityProperty: true, opacityProperty: true }));
      }
    }
  };
  walk(document, false);

  const found = candidates.flatMap(({ element, hidden }, order) => {
    const field = element as HTMLInputElement;
    const tag = element.tagName;
    const editable =
      element.isContentEditable ||
      (!field.disabled && !field.readOnly &&
        (tag === "TEXTAREA" || (tag === "INPUT" && !/^(button|submit|reset|checkbox|radio|file|image|range|color)$/.test(field.type))));
    const box = element.getBoundingClientRect();
    const visible = !hidden && box.width > 0 && box.height > 0 && element.checkVisibility({ visibilityProperty: true, opacityProperty: true });
    // a composer can be transparent or without size and still take text
    if (!visible && !(editable && element.checkVisibility({ visibilityProperty: true }))) return [];

    const attribute = (name: string) => tidy(element.getAttribute(name));
    const root = element.getRootNode() as Document;
    const labelledBy = tidy(attribute("aria-labelledby").split(" ").map((id) => (id && root.getElementById?.(id)?.innerText) || "").join(" "));
    const hint = attribute("aria-placeholder") || attribute("data-placeholder") || tidy(element.querySelector("[data-placeholder]")?.getAttribute("data-placeholder"));
    const buttonValue = tag === "INPUT" && ["button", "submit"].includes(field.type) ? tidy(field.value) : "";
    const own = tidy(field.labels?.[0]?.innerText);
    // what is in a text field is not its name
    const names = editable || /^(textbox|searchbox|combobox)$/.test(attribute("role"))
      ? [attribute("aria-label"), labelledBy, tidy(field.placeholder), hint, own, attribute("title"), attribute("name")]
      : [attribute("aria-label"), tidy(element.innerText), buttonValue, tidy(field.placeholder), hint, labelledBy, attribute("name"), attribute("title")];

    let rank = wanted ? -1 : 0;
    for (const name of wanted ? [...names, attribute("title")] : []) {
      const text = fold(name);
      const score = text === wanted ? 0 : text.startsWith(wanted) ? 1 : text.includes(wanted) ? 2 : -1;
      if (score >= 0 && (rank < 0 || score < rank)) rank = score;
    }
    if (rank < 0) return [];

    let x = box.x;
    let y = box.y;
    for (let frame = element.ownerDocument.defaultView?.frameElement; frame; frame = frame.ownerDocument.defaultView?.frameElement) {
      const outer = frame.getBoundingClientRect();
      x += outer.x + frame.clientLeft;
      y += outer.y + frame.clientTop;
    }
    const inViewport = x + box.width > 0 && y + box.height > 0 && x < innerWidth && y < innerHeight;
    const label = (names.find(Boolean) ?? "").slice(0, 60);
    return [{ element, order, rank, entry: { tag: tag.toLowerCase(), label, visible, inViewport, editable } }];
  });

  // Too many: keep the text fields, then what is on screen; a composer is often last in a long page.
  const weight = (item: (typeof found)[number]) => (item.entry.editable ? 0 : item.entry.inViewport ? 1 : 2);
  found.sort((a, b) => a.rank - b.rank || weight(a) - weight(b) || a.order - b.order);
  const kept = found.slice(0, LIMIT);
  if (!wanted) kept.sort((a, b) => a.order - b.order);
  (window as any).__duckElements = kept.map((item) => item.element);
  (window as any).__duckLabels = kept.map((item) => item.entry.label);
  return kept.map((item) => item.entry);
};
