import { useState } from "react";
import { Button } from "@/components/Button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/Dialog";
import type { BaseModalProps, ConfirmModalProps } from "@/containers/ModalRoot/models";

export default function ConfirmDialog({ data, onClose }: BaseModalProps<ConfirmModalProps>) {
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
      setError(failure instanceof Error ? failure.message : "Something went wrong. Try again.");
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
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={onClose}>
            Cancel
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
