import { useSyncExternalStore } from "react";

/** A passage the user selected in the open document to ask the assistant about. */
export interface AskAiSelection {
  artifactId: string;
  /** The selection as Markdown, the form the assistant reads. */
  text: string;
}

let current: AskAiSelection | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Puts the selection beside the message box; null takes it away. */
export function askAboutSelection(selection: AskAiSelection | null): void {
  current = selection;
  listeners.forEach((listener) => listener());
}

export function useAskAiSelection(): AskAiSelection | null {
  return useSyncExternalStore(subscribe, () => current);
}
