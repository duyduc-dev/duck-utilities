import { useState, type SubmitEvent } from "react";
import type { MemorySettings } from "@/api/memory/models";
import { Button } from "@duckutils/ui-kit/components/Button";
import { useT } from "@/i18n";
import { useSaveMemorySettings } from "@/queries/memory/save-settings";
import { memoryError } from "@/utilities/memory";
import { messageText } from "@/utilities/message";

const MAX_LENGTH = 4000;

/** What the user wants kept in mind in every chat. */
export function Instructions({ settings }: { settings: MemorySettings }) {
  const { t, language } = useT();
  const save = useSaveMemorySettings();
  // null: nothing typed since the last save, so the saved text is shown
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? settings.customInstructions;
  const changed = text.trim() !== settings.customInstructions;

  function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    save.mutate(
      { ...settings, customInstructions: text.trim() },
      { onSuccess: () => setDraft(null) },
    );
  }

  return (
    <form onSubmit={handleSubmit} className="pt-4 pb-2">
      <h3 className="text-title font-semibold">{t("settings:memory.instructions")}</h3>
      <p className="mt-3 text-muted-foreground">{t("settings:memory.instructionsHint")}</p>
      <textarea
        aria-label={t("settings:memory.instructions")}
        placeholder={t("settings:memory.instructionsPlaceholder")}
        value={text}
        maxLength={MAX_LENGTH}
        rows={4}
        onChange={(event) => setDraft(event.target.value)}
        className="mt-3 w-full resize-y rounded-lg border border-transparent bg-muted px-3 py-2 outline-none placeholder:text-muted-foreground focus-visible:border-ring"
      />
      <div className="flex flex-wrap items-center justify-end gap-2">
        {save.isError ? (
          <p role="alert" className="mr-auto text-destructive">
            {messageText(memoryError(save.error), t)}
          </p>
        ) : save.isSuccess && !changed ? (
          <p role="status" className="mr-auto text-muted-foreground">
            {t("settings:account.saved")}
          </p>
        ) : null}
        <span className="text-muted-foreground">
          {text.length.toLocaleString(language)} / {MAX_LENGTH.toLocaleString(language)}
        </span>
        <Button type="submit" size="sm" disabled={!changed || save.isPending}>
          {t("settings:account.save")}
        </Button>
      </div>
    </form>
  );
}
