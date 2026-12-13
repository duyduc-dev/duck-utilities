import type { ChangeEvent } from "react";
import { ArrowUpIcon, PaperclipIcon, StopIcon } from "@phosphor-icons/react";
import type { ModelChoice } from "@/app/Chat/models";
import { Button } from "@/components/Button";
import { ATTACHMENT_ACCEPT } from "@/utilities/attachments";
import { ModelPicker } from "./ModelPicker";

interface ComposerToolbarProps {
  choice: ModelChoice;
  streaming: boolean;
  canSend: boolean;
  onAttach: (files: File[]) => void;
  onSend: () => void;
  onStop: () => void;
}

/** Under the box: attach, the note about answers, the model and send or stop. */
export function ComposerToolbar({
  choice,
  streaming,
  canSend,
  onAttach,
  onSend,
  onStop,
}: ComposerToolbarProps) {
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
        <span className="sr-only">Attach images or files</span>
        <input
          type="file"
          multiple
          accept={ATTACHMENT_ACCEPT}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
          onChange={handlePick}
        />
      </label>
      <p className="col-span-2 row-start-2 text-center text-xs text-muted-foreground sm:col-span-1 sm:col-start-2 sm:row-start-1">
        Answers can be wrong. Check anything important.
      </p>
      <div className="col-start-2 row-start-1 flex items-center justify-end gap-1 sm:col-start-3">
        <ModelPicker {...choice} />
        {streaming ? (
          <Button
            variant="outline"
            size="icon-sm"
            className="rounded-full"
            aria-label="Stop generating"
            onClick={onStop}
          >
            <StopIcon aria-hidden weight="fill" />
          </Button>
        ) : (
          <Button
            size="icon-sm"
            className="rounded-full"
            aria-label="Send message"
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
