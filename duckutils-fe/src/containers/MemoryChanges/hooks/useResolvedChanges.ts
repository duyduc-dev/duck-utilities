import { create } from "zustand";

export type Resolution = "saved" | "dismissed" | "undone";

interface ResolvedChanges {
  resolved: Record<string, Resolution>;
  resolve: (key: string, resolution: Resolution) => void;
}

/** What the user answered to each change: kept apart from the rows, which the list unmounts while scrolling. */
export const useResolvedChanges = create<ResolvedChanges>()((set) => ({
  resolved: {},
  resolve: (key, resolution) =>
    set((state) => ({ resolved: { ...state.resolved, [key]: resolution } })),
}));
