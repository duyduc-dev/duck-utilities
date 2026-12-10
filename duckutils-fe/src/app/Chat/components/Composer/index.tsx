import { useState, type KeyboardEvent } from "react";
import { ArrowUpIcon, FileTextIcon, PaperclipIcon, StopIcon, XIcon } from "@phosphor-icons/react";
import type { ModelChoice, SendInput } from "@/app/Chat/models";
import { Button } from "@/components/Button";
import { fileProblem } from "@/utilities/jobs";
import { ModelPicker } from "./ModelPicker";

interface ComposerProps {
  streaming: boolean;
  disabled: boolean;
  error: string;
  choice: ModelChoice;
  /** First text in the box, such as a chosen suggestion (the parent re-keys to change it). */
  seed: string;
  onSend: (input: SendInput) => void;
  onStop: () => void;
}

export function Composer({
  streaming,
  disabled,
  error,
  choice,
  seed,
  onSend,
  onStop,
}: ComposerProps) {
  const [text, setText] = useState(seed);
  const [file, setFile] = useState<File>();
  const [problem, setProblem] = useState("");
  const canSend = !!text.trim() && !disabled && !!choice.selected;

  const submit = () => {
    if (!canSend || streaming) return;
    onSend({ text: text.trim(), file });
    setText("");
    setFile(undefined);
  };

  const handleKey = (event: KeyboardEvent) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
  };

  const handlePick = (picked: File | undefined, input: HTMLInputElement) => {
    if (picked) {
      const reason = fileProblem(picked);
      setProblem(reason);
      setFile(reason ? undefined : picked);
    }
    // Allows choosing the same file again.
    input.value = "";
  };

  const shownError = problem || error;

  return (
    <div className="shrink-0 px-4 pb-4">
      <div className="mx-auto flex max-w-3xl flex-col gap-2">
        {shownError ? (
          <div
            role="alert"
            className="rounded-lg border border-destructive px-2.5 py-2 text-destructive"
          >
            {shownError}
          </div>
        ) : null}
        {file ? (
          <span className="inline-flex max-w-full items-center gap-2 self-start rounded-lg bg-muted py-1 pr-1 pl-2 text-xs">
            <FileTextIcon aria-hidden className="size-3.5 shrink-0" />
            <span className="truncate">{file.name}</span>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Remove attachment"
              onClick={() => setFile(undefined)}
            >
              <XIcon aria-hidden />
            </Button>
          </span>
        ) : null}
        <textarea
          aria-label="Message"
          rows={1}
          placeholder="Reply"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={handleKey}
          className="min-h-[42px] max-h-32 w-full resize-none overflow-y-auto rounded-xl border border-border bg-card px-3 py-2.5 text-sm leading-5 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 [field-sizing:content]"
        />
        <div className="grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-1 sm:grid-cols-[1fr_auto_1fr]">
          <label className="relative inline-flex size-8 cursor-pointer items-center justify-center rounded-lg hover:bg-muted has-focus-visible:ring-2 has-focus-visible:ring-ring">
            <PaperclipIcon aria-hidden className="size-4" />
            <span className="sr-only">Attach a PDF</span>
            <input
              type="file"
              accept="application/pdf"
              className="absolute inset-0 size-full cursor-pointer opacity-0"
              onChange={(event) => handlePick(event.target.files?.[0], event.target)}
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
                onClick={submit}
              >
                <ArrowUpIcon aria-hidden />
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
