import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import { ModalId, type BaseModalProps } from "./models";

const ConfirmDialog = lazy(() => import("./Modals/ConfirmDialog"));

export const MODAL_REGISTRY: Record<
  ModalId,
  LazyExoticComponent<ComponentType<BaseModalProps<never>>>
> = {
  [ModalId.CONFIRM]: ConfirmDialog,
};
