import { Button } from "@duckutils/ui-kit/components/Button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@duckutils/ui-kit/components/Dialog";
import { useT } from "@/i18n";

interface FullAccessDialogProps {
  open: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Asked once before Full access is turned on: it never asks again until the user picks another mode. */
export function FullAccessDialog({ open, onConfirm, onCancel }: FullAccessDialogProps) {
  const { t } = useT();

  function handleOpenChange(next: boolean) {
    if (!next) onCancel();
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent showCloseButton={false} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("chat:browser.mode.confirm.title")}</DialogTitle>
          <DialogDescription>{t("chat:browser.mode.confirm.body")}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" onClick={onCancel}>
            {t("chat:browser.mode.confirm.cancel")}
          </Button>
          <Button variant="default" onClick={onConfirm}>
            {t("chat:browser.mode.confirm.on")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
