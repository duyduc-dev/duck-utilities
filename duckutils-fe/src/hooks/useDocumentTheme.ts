import { useSyncExternalStore } from "react";

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}

const read = (): "light" | "dark" =>
  (document.documentElement.classList.contains("dark") ? "dark" : "light");

/**
 * The theme on screen. Unlike `useTheme`, it follows a change made by any component, because it reads the class
 * on <html> instead of its own copy of the setting.
 */
export const useDocumentTheme = () => useSyncExternalStore(subscribe, read);
