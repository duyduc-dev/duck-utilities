import { create } from "zustand";
import type { ResetTourStore } from "@/containers/ResetTour/models";

export const useResetTourStore = create<ResetTourStore>((set) => ({
  requested: false,
  request: () => set({ requested: true }),
  clear: () => set({ requested: false }),
}));
