import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import { ModalId, type BaseModalProps } from "./models";

const AvatarCropDialog = lazy(() => import("./Modals/AvatarCropDialog"));
const ConfirmDialog = lazy(() => import("./Modals/ConfirmDialog"));
const ImportChatsDialog = lazy(() => import("./Modals/ImportChatsDialog"));
const ImportMemoryDialog = lazy(() => import("./Modals/ImportMemoryDialog"));

export const MODAL_REGISTRY: Record<
  ModalId,
  LazyExoticComponent<ComponentType<BaseModalProps<never>>>
> = {
  [ModalId.CONFIRM]: ConfirmDialog,
  [ModalId.IMPORT_CHATS]: ImportChatsDialog,
  [ModalId.AVATAR_CROP]: AvatarCropDialog,
  [ModalId.IMPORT_MEMORY]: ImportMemoryDialog,
};
