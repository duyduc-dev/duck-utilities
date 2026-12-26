import { useState } from "react";
import { Button } from "@duckutils/ui-kit/components/Button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@duckutils/ui-kit/components/Dialog";
import type { BaseModalProps, ConfirmModalProps } from "@/containers/ModalRoot/models";
import { useT } from "@/i18n";
import { messageText } from "@/utilities/message";

export default function ConfirmDialog({ data, onClose }: BaseModalProps<ConfirmModalProps>) {
  const { t } = useT();
  const { title, description, confirmLabel, destructive, onConfirm } = data;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  function handleOpenChange(open: boolean) {
    // it cannot be closed while the request runs
    if (!open && !pending) onClose();
  }

  async function handleConfirm() {
    setPending(true);
    setError("");
    try {
      await onConfirm();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "errors:other");
      setPending(false);
      return;
    }
    onClose();
  }

  return (
    <Dialog open onOpenChange={handleOpenChange}>
      <DialogContent showCloseButton={!pending}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {error ? (
          <p role="alert" className="px-5 text-destructive">
            {messageText(error, t)}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={onClose}>
            {t("common:actions.cancel")}
          </Button>
          <Button
            variant={destructive ? "destructive" : "default"}
            disabled={pending}
            onClick={() => void handleConfirm()}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
