import { useState, type SubmitEvent } from "react";
import { ArrowUpIcon, SpinnerIcon } from "@phosphor-icons/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import { useT } from "@/i18n";
import { useEditMemory } from "@/queries/memory/edit-memory";
import { editSummary, MAX_EDIT_LENGTH, memoryError } from "@/utilities/memory";
import { messageText } from "@/utilities/message";

/** Changing the memory by saying what to change. */
export function EditInput() {
  const { t } = useT();
  const edit = useEditMemory();
  const [instruction, setInstruction] = useState("");

  function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    const text = instruction.trim();
    if (!text || edit.isPending) return;
    edit.mutate({ instruction: text, mode: "edit" }, { onSuccess: () => setInstruction("") });
  }

  return (
    <form onSubmit={handleSubmit} className="shrink-0 px-5 pt-2 pb-4">
      {edit.isError ? (
        <p role="alert" className="px-3 pb-1 text-destructive">
          {messageText(memoryError(edit.error), t)}
        </p>
      ) : edit.data ? (
        <p role="status" className="px-3 pb-1 text-muted-foreground">
          {editSummary(edit.data.changes, t)}
        </p>
      ) : null}
      <div className="flex items-center gap-2 rounded-full border bg-background py-1.5 pr-1.5 pl-4 shadow-sm focus-within:border-ring">
        <input
          aria-label={t("settings:memory.tell")}
          placeholder={t("settings:memory.tell")}
          value={instruction}
          maxLength={MAX_EDIT_LENGTH}
          onChange={(event) => setInstruction(event.target.value)}
          className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground"
        />
        <Button
          type="submit"
          variant="secondary"
          size="icon-sm"
          className="rounded-full"
          aria-label={t("common:actions.send")}
          disabled={!instruction.trim() || edit.isPending}
        >
          {edit.isPending ? (
            <SpinnerIcon aria-hidden className="animate-spin" />
          ) : (
            <ArrowUpIcon aria-hidden />
          )}
        </Button>
      </div>
    </form>
  );
}
