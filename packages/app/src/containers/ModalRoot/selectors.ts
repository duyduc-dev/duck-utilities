import type { ModalStoreState } from "./models";

export const selectModalStack = (store: ModalStoreState) => store.stack;
export const selectOpenModal = (store: ModalStoreState) => store.openModal;
export const selectCloseModal = (store: ModalStoreState) => store.closeModal;
