import { useEffect, useSyncExternalStore } from "react";
import { useMediaQuery } from "@/hooks/useMediaQuery";

export type ThemePreference = "light" | "dark" | "system";

const STORAGE_KEY = "theme";
const listeners = new Set<() => void>();

function readStored(): ThemePreference {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null");
    return stored === "dark" || stored === "system" ? stored : "light";
  } catch {
    return "light";
  }
}

// kept here as well, so a choice still holds when storage is blocked
let preference: ThemePreference | undefined;

const read = () => (preference ??= readStored());

function setPreference(next: ThemePreference) {
  preference = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // the choice then lasts until the page is left
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The theme chosen, the one on screen, and the ways to change it. */
export function useTheme() {
  const chosen = useSyncExternalStore(subscribe, read);
  const systemDark = useMediaQuery("(prefers-color-scheme: dark)");
  const theme: "light" | "dark" = chosen === "system" ? (systemDark ? "dark" : "light") : chosen;

  useEffect(() => {
    const root = window.document.documentElement;
    root.classList.remove("light", "dark");
    root.classList.add(theme);
  }, [theme]);

  return {
    theme,
    preference: chosen,
    setPreference,
    toggleTheme: () => setPreference(theme === "dark" ? "light" : "dark"),
    isDark: theme === "dark",
  };
}
