import { useState, type SubmitEvent } from "react";
import { CheckIcon, CopyIcon } from "@phosphor-icons/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@duckutils/ui-kit/components/Dialog";
import type { BaseModalProps } from "@/containers/ModalRoot/models";
import { useCopy } from "@/hooks/useCopy";
import { useT } from "@/i18n";
import { useEditMemory } from "@/queries/memory/edit-memory";
import { editSummary, MAX_EDIT_LENGTH, memoryError } from "@/utilities/memory";
import { messageText } from "@/utilities/message";

/** Another assistant is asked what it knows; what it answers is pasted here. */
export default function ImportMemoryDialog({ onClose }: BaseModalProps) {
  const { t } = useT();
  const edit = useEditMemory();
  const { copied, copy } = useCopy();
  const [pasted, setPasted] = useState("");
  const prompt = t("settings:memory.importPrompt");

  function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    edit.mutate({ instruction: pasted.trim(), mode: "import" });
  }

  function handleOpenChange(open: boolean) {
    // it cannot be closed while the request runs
    if (!open && !edit.isPending) onClose();
  }

  return (
    <Dialog open onOpenChange={handleOpenChange}>
      <DialogContent
        className="max-h-(--dialog-h) max-w-lg overflow-y-auto"
        showCloseButton={!edit.isPending}
      >
        <DialogHeader>
          <DialogTitle>{t("settings:memory.import")}</DialogTitle>
          <DialogDescription>{t("settings:memory.importSteps")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="mx-5 rounded-lg bg-muted p-3">
            <p className="whitespace-pre-wrap">{prompt}</p>
            <div className="mt-2 flex justify-end">
              <Button variant="outline" size="sm" onClick={() => copy(prompt)}>
                {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
                {copied ? t("common:actions.copied") : t("common:actions.copy")}
              </Button>
            </div>
          </div>
          <textarea
            aria-label={t("settings:memory.importPaste")}
            placeholder={t("settings:memory.importPaste")}
            value={pasted}
            maxLength={MAX_EDIT_LENGTH}
            rows={6}
            disabled={edit.isPending || edit.isSuccess}
            onChange={(event) => setPasted(event.target.value)}
            className="mx-5 resize-y rounded-lg border bg-background px-2.5 py-2 outline-none focus-visible:border-ring disabled:opacity-60"
          />
          {edit.isError ? (
            <p role="alert" className="px-5 text-destructive">
              {messageText(memoryError(edit.error), t)}
            </p>
          ) : null}
          {edit.data ? (
            <p role="status" className="px-5">
              {editSummary(edit.data.changes, t)}
            </p>
          ) : null}
          <DialogFooter>
            {edit.isSuccess ? (
              <Button onClick={onClose}>{t("common:actions.done")}</Button>
            ) : (
              <>
                <Button variant="outline" disabled={edit.isPending} onClick={onClose}>
                  {t("common:actions.cancel")}
                </Button>
                <Button type="submit" disabled={!pasted.trim() || edit.isPending}>
                  {edit.isPending
                    ? t("settings:memory.importing")
                    : t("settings:memory.importAction")}
                </Button>
              </>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
