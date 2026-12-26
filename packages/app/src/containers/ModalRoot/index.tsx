import { Suspense } from "react";
import { MODAL_REGISTRY } from "./registry";
import { selectCloseModal, selectModalStack } from "./selectors";
import { useModalStore } from "@/hooks/useModalStore";

/** The only place modals are rendered: mounted once at the root, opened from anywhere with `useModalStore`. */
export function ModalRoot() {
  const stack = useModalStore(selectModalStack);
  const closeModal = useModalStore(selectCloseModal);

  return (
    <>
      {stack.map((entry) => {
        const Modal = MODAL_REGISTRY[entry.id];

        return (
          <Suspense key={entry.id} fallback={null}>
            <Modal
              modalId={entry.id}
              data={entry.props as never}
              onClose={() => closeModal(entry.id)}
            />
          </Suspense>
        );
      })}
    </>
  );
}
