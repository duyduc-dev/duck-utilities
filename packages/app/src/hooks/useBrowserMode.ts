import { create } from "zustand";
import { persist } from "zustand/middleware";
import { BrowserMode } from "@/lib/browser/models";
import { provideMode } from "@/lib/browser/service";

interface BrowserModeState {
  mode: BrowserMode;
  setMode: (mode: BrowserMode) => void;
}

/** What the user chose for the browser, Auto until they pick (Full only after the user confirmed it); read outside React too, when a request arrives. */
export const useBrowserMode = create<BrowserModeState>()(
  persist(
    (set) => ({
      mode: BrowserMode.Auto,
      setMode: (mode) => set({ mode }),
    }),
    { name: "duckutils-browser-mode" },
  ),
);

provideMode(() => useBrowserMode.getState().mode);
