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
        <div className="flex flex-col gap-2 rounded-2xl bg-card p-3 ring-1 ring-foreground/10">
          {file ? (
            <span className="inline-flex max-w-full items-center gap-2 self-start rounded-lg bg-muted py-1 pr-1 pl-2">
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
            rows={2}
            placeholder="Message DuckUtils"
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={handleKey}
            className="w-full resize-none bg-transparent text-sm leading-relaxed outline-none"
          />
          <div className="flex items-center justify-between gap-2">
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
            <div className="flex items-center gap-2">
              <ModelPicker {...choice} />
              {streaming ? (
                <Button
                  variant="outline"
                  className="size-9 rounded-full"
                  aria-label="Stop generating"
                  onClick={onStop}
                >
                  <StopIcon aria-hidden weight="fill" />
                </Button>
              ) : (
                <Button
                  className="size-9 rounded-full"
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
        <p className="text-center text-muted-foreground">
          Answers can be wrong. Check anything important.
        </p>
      </div>
    </div>
  );
}
