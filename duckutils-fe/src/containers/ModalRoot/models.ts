export interface ModalEntry<K extends ModalId = ModalId> {
  id: K;
  props: ModalPropsMap[K];
}

type OpenModalFn = <K extends ModalId>(id: K, props: ModalPropsMap[K]) => void;

export interface ModalStoreState {
  /** The modals on screen; opening one puts it on top of the others. */
  stack: ModalEntry[];
  openModal: OpenModalFn;
  /** Closes the modal with this id, or the top one without an id. */
  closeModal: (id?: ModalId) => void;
  closeAll: () => void;
}

/** What every modal in the registry receives. */
export interface BaseModalProps<T = unknown> {
  data: T;
  onClose: () => void;
  modalId: ModalId;
}

/** Add an id here, its props below, and the modal to `registry.ts`. */
export const ModalId = {
  CONFIRM: "CONFIRM",
  IMPORT_CHATS: "IMPORT_CHATS",
  AVATAR_CROP: "AVATAR_CROP",
  IMPORT_MEMORY: "IMPORT_MEMORY",
} as const;

export type ModalId = (typeof ModalId)[keyof typeof ModalId];

export interface ConfirmModalProps {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  /** The modal stays open, with its buttons off, until this settles; it closes on success. */
  onConfirm: () => Promise<unknown> | void;
}

export interface AvatarCropModalProps {
  /** The picture chosen, already checked to be one. */
  file: File;
}

interface ModalPropsMap {
  [ModalId.CONFIRM]: ConfirmModalProps;
  [ModalId.IMPORT_CHATS]: Record<string, never>;
  [ModalId.AVATAR_CROP]: AvatarCropModalProps;
  [ModalId.IMPORT_MEMORY]: Record<string, never>;
}
