import type { ChangeEvent } from "react";
import { ArrowUpIcon, PaperclipIcon, StopIcon } from "@phosphor-icons/react";
import type { ModelChoice } from "@/app/Chat/models";
import { Button } from "@duckutils/ui-kit/components/Button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@duckutils/ui-kit/components/Tooltip";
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
  /** A file is still going up: send waits, and says so. */
  waitingUpload?: boolean;
  onAttach: (files: File[]) => void;
  onSend: () => void;
  onStop: () => void;
}

/** In the reply box, under the text: attach, the mode, the model and send or stop. */
export function ComposerToolbar({
  choice,
  browserConnected,
  streaming,
  canSend,
  waitingUpload = false,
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
    <div className="flex items-center gap-2">
      <label className="relative inline-flex size-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring">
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
      <div className="ml-auto flex items-center justify-end gap-1">
        <PermissionModePicker browserConnected={browserConnected} />
        <ModelPicker {...choice} />
        {streaming ? (
          <Button
            className="ml-1 h-9 rounded-full px-4"
            aria-label={t("chat:composer.stop")}
            onClick={onStop}
          >
            <StopIcon aria-hidden weight="fill" />
            {t("chat:composer.stop")}
          </Button>
        ) : (
          <Tooltip>
            <TooltipTrigger
              render={<span className="ml-1 inline-flex" tabIndex={waitingUpload ? 0 : -1} />}
              disabled={!waitingUpload}
            >
              <Button
                size="icon"
                className="size-9 rounded-full transition-transform duration-120 ease-calm active:scale-[0.94]"
                aria-label={t("chat:composer.send")}
                disabled={!canSend}
                onClick={onSend}
              >
                <ArrowUpIcon aria-hidden />
              </Button>
            </TooltipTrigger>
            {waitingUpload ? (
              <TooltipContent side="top">{t("chat:composer.waitUpload")}</TooltipContent>
            ) : null}
          </Tooltip>
        )}
      </div>
    </div>
  );
}
