import { create } from "zustand";
import { persist } from "zustand/middleware";
import { BrowserMode } from "@/lib/browser/models";

interface BrowserModeState {
  mode: BrowserMode;
  setMode: (mode: BrowserMode) => void;
}

/** What the user chose for the browser; read outside React too, when a request arrives. */
export const useBrowserMode = create<BrowserModeState>()(
  persist(
    (set) => ({
      mode: BrowserMode.Manual,
      setMode: (mode) => set({ mode }),
    }),
    { name: "duckutils-browser-mode" },
  ),
);
