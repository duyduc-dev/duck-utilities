import { create } from "zustand";
import type { ModalEntry, ModalStoreState } from "@/containers/ModalRoot/models";

export const useModalStore = create<ModalStoreState>((set) => ({
  stack: [],

  // opening a modal that is already open moves it to the top with the new props
  openModal: (id, props) =>
    set((state) => ({
      stack: [...state.stack.filter((entry) => entry.id !== id), { id, props } as ModalEntry],
    })),

  closeModal: (id) =>
    set((state) => ({
      stack: id ? state.stack.filter((entry) => entry.id !== id) : state.stack.slice(0, -1),
    })),

  closeAll: () => set({ stack: [] }),
}));
