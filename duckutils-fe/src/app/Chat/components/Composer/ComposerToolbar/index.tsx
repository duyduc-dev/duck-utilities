import type { ChangeEvent } from "react";
import { ArrowUpIcon, PaperclipIcon, StopIcon } from "@phosphor-icons/react";
import type { ModelChoice } from "@/app/Chat/models";
import { Button } from "@/components/Button";
import { ATTACHMENT_ACCEPT } from "@/utilities/attachments";
import { ModelPicker } from "./ModelPicker";
import { PermissionModePicker } from "./PermissionModePicker";
import { useT } from "@/i18n";

interface ComposerToolbarProps {
  choice: ModelChoice;
  /** The extension answered, so there is nothing to install. */
  browserConnected: boolean;
  streaming: boolean;
  canSend: boolean;
  onAttach: (files: File[]) => void;
  onSend: () => void;
  onStop: () => void;
}

/** Under the box: attach, the note about answers, the model and send or stop. */
export function ComposerToolbar({
  choice,
  browserConnected,
  streaming,
  canSend,
  onAttach,
  onSend,
  onStop,
}: ComposerToolbarProps) {
  const { t } = useT();
  function handlePick(event: ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files;
    if (picked?.length) onAttach([...picked]);
    // Allows choosing the same file again.
    event.target.value = "";
  }

  return (
    <div className="grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-1 sm:grid-cols-[1fr_auto_1fr]">
      <label className="relative inline-flex size-8 cursor-pointer items-center justify-center rounded-lg hover:bg-muted has-focus-visible:ring-2 has-focus-visible:ring-ring">
        <PaperclipIcon aria-hidden className="size-4" />
        <span className="sr-only">{t("chat:composer.attach")}</span>
        <input
          type="file"
          multiple
          accept={ATTACHMENT_ACCEPT}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
          onChange={handlePick}
        />
      </label>
      <p className="col-span-2 row-start-2 text-center text-xs text-muted-foreground sm:col-span-1 sm:col-start-2 sm:row-start-1">
        {t("chat:composer.disclaimer")}
      </p>
      <div className="col-start-2 row-start-1 flex items-center justify-end gap-1 sm:col-start-3">
        <PermissionModePicker browserConnected={browserConnected} />
        <ModelPicker {...choice} />
        {streaming ? (
          <Button
            variant="outline"
            size="icon-sm"
            className="rounded-full"
            aria-label={t("chat:composer.stop")}
            onClick={onStop}
          >
            <StopIcon aria-hidden weight="fill" />
          </Button>
        ) : (
          <Button
            size="icon-sm"
            className="rounded-full"
            aria-label={t("chat:composer.send")}
            disabled={!canSend}
            onClick={onSend}
          >
            <ArrowUpIcon aria-hidden />
          </Button>
        )}
      </div>
    </div>
  );
}
