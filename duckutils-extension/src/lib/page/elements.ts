// Sent to the page: small functions on an element of the last list, or on the focused one. Chrome sends
// each as it is, so none uses anything from another file.

import type { ElementFacts } from "../risk.ts";

// Sent to the page: brings the element into view and says where it is in the top page's viewport.
export const pagePoint = (index: number) => {
  const element = (window as any).__duckElements?.[index] as HTMLElement | undefined;
  if (!element?.isConnected) return null;
  element.scrollIntoView({ block: "center", inline: "center" });
  const box = element.getBoundingClientRect();
  let x = box.x + box.width / 2;
  let y = box.y + box.height / 2;
  // inside a frame, add where the frame is
  for (let frame = element.ownerDocument.defaultView?.frameElement; frame; frame = frame.ownerDocument.defaultView?.frameElement) {
    const outer = frame.getBoundingClientRect();
    const style = frame.ownerDocument.defaultView!.getComputedStyle(frame);
    x += outer.x + frame.clientLeft + parseFloat(style.paddingLeft);
    y += outer.y + frame.clientTop + parseFloat(style.paddingTop);
  }
  return { x, y, w: box.width, h: box.height, name: ((window as any).__duckLabels?.[index] ?? "") as string };
};

// Sent to the page: whether text can go into the element. "opens" is a box that gets its field when clicked.
export const pageFieldKind = (index: number): "gone" | "editable" | "opens" | "no" => {
  const element = (window as any).__duckElements?.[index] as HTMLInputElement | undefined;
  if (!element?.isConnected) return "gone";
  const tag = element.tagName;
  const writable = !element.disabled && !element.readOnly;
  const textInput = tag === "INPUT" && !/^(button|submit|reset|checkbox|radio|file|image|range|color|hidden)$/.test(element.type);
  if (element.isContentEditable || (writable && (tag === "TEXTAREA" || textInput))) return "editable";
  return /^(combobox|textbox|searchbox)$/.test(element.getAttribute("role") ?? "") ? "opens" : "no";
};

// Sent to the page after the click: puts the focus on the field and remembers what it held.
export const pageFocusField = (index: number): boolean => {
  const element = (window as any).__duckElements?.[index] as HTMLInputElement;
  const deepest = () => {
    let active = document.activeElement as any;
    for (;;) {
      const inner = active?.shadowRoot?.activeElement ?? (active?.tagName === "IFRAME" ? active.contentDocument?.activeElement : null);
      if (!inner) return active;
      active = inner;
    }
  };
  const fits = (node: any) => !!node && (node.isContentEditable || node.tagName === "INPUT" || node.tagName === "TEXTAREA");
  let field: any = deepest();
  if (fits(element)) {
    // the click may have landed on something lying over the field
    if (field !== element && !element.contains(field)) element.focus();
    field = deepest();
    if (field !== element && !element.contains(field)) return false;
    field = element;
  }
  if (!fits(field)) return false;
  (window as any).__duckField = { field, before: field.isContentEditable ? field.textContent : field.value };
  return true;
};

export const pageFieldChanged = (): boolean => {
  const held = (window as any).__duckField;
  delete (window as any).__duckField;
  if (!held) return true;
  return (held.field.isContentEditable ? held.field.textContent : held.field.value) !== held.before;
};

export const pageClick = (index: number): boolean => {
  const element = (window as any).__duckElements?.[index] as HTMLElement | undefined;
  if (!element?.isConnected) return false;
  element.scrollIntoView({ block: "center", inline: "center" });
  element.click();
  return true;
};

// Typing without the debugger. The field has been checked with pageFieldKind.
export const pageType = (index: number, text: string): boolean => {
  const element = (window as any).__duckElements?.[index] as HTMLInputElement;
  element.scrollIntoView({ block: "center", inline: "center" });
  element.focus();
  if (element.isContentEditable) {
    const before = element.textContent;
    element.ownerDocument.execCommand("insertText", false, text);
    return !text || element.textContent !== before;
  }
  // The native setter keeps React-style controlled inputs in step.
  const proto = element.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const before = element.value;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(element, before + text);
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
  return !text || element.value !== before;
};

export type ScrollDirection = "up" | "down" | "top" | "bottom";

// Scrolls the window, or the largest scrollable box when the window itself does not scroll.
export const pageScroll = (direction: ScrollDirection): string => {
  const root = document.scrollingElement ?? document.documentElement;
  const scrolls = (element: Element) =>
    element.scrollHeight > element.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(element).overflowY);
  const box =
    root.scrollHeight > root.clientHeight + 1
      ? root
      : [...document.querySelectorAll("*")].filter(scrolls).sort((a, b) => b.clientHeight * b.clientWidth - a.clientHeight * a.clientWidth)[0];
  if (!box) return "The page does not scroll";
  const page = box.clientHeight * 0.8;
  const top = direction === "top" ? 0 : direction === "bottom" ? box.scrollHeight : box.scrollTop + (direction === "up" ? -page : page);
  box.scrollTo({ top, behavior: "instant" });
  return `Scrolled ${direction}: ${Math.round(box.scrollTop + box.clientHeight)} of ${box.scrollHeight} px`;
};

// Sent to the page. Returns the chosen option's label, or the reason it could not choose.
export const pageSelect = (index: number, wanted: string): { chosen?: string; error?: string } => {
  const element = (window as any).__duckElements?.[index] as HTMLSelectElement | undefined;
  if (!element?.isConnected) return { error: 'That element is gone. Send "list" again.' };
  if (element.tagName !== "SELECT") return { error: "That element is not a dropdown; click it and pick from the list" };
  const text = wanted.trim().toLowerCase();
  const options = [...element.options];
  const option = options.find((item) => item.label.trim().toLowerCase() === text || item.value.toLowerCase() === text);
  if (!option || option.disabled) return { error: `No such option. Options: ${options.map((item) => item.label.trim()).slice(0, 50).join(", ")}` };
  element.value = option.value;
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
  return { chosen: option.label.trim() };
};

// Sent to the page: what an element of the last list is, to judge the risk and to name it to the user.
export const pageDescribe = (index: number): ElementFacts | null => {
  const element = (window as any).__duckElements?.[index] as HTMLInputElement | undefined;
  if (!element?.isConnected) return null;
  const name: string = (window as any).__duckLabels?.[index] ?? "";
  const autocomplete = element.getAttribute("autocomplete") ?? "";
  return {
    name: name.slice(0, 120),
    secret: element.type === "password" || /password|cc-|one-time-code/.test(autocomplete),
    submits: !!element.form && element.type === "submit" && !element.closest("[role=search]") && !element.form.querySelector("input[type=search]"),
  };
};

/** Whether Enter or Space would act in a search box only. */
export const pageInSearch = () => {
  let active = document.activeElement as any;
  for (;;) {
    const inner = active?.shadowRoot?.activeElement ?? (active?.tagName === "IFRAME" ? active.contentDocument?.activeElement : null);
    if (!inner) return !!active?.matches("input[type=search], [role=search] input, [role=searchbox]");
    active = inner;
  }
};
