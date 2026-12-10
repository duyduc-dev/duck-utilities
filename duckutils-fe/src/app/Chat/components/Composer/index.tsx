import { useState, type ClipboardEvent, type DragEvent, type KeyboardEvent } from "react";
import { ArrowUpIcon, PaperclipIcon, StopIcon } from "@phosphor-icons/react";
import type { ModelChoice, SendInput } from "@/app/Chat/models";
import { Button } from "@/components/Button";
import { useAttachmentDrafts } from "@/hooks/useAttachmentDrafts";
import { ATTACHMENT_ACCEPT } from "@/utilities/attachments";
import { AttachmentTray } from "./AttachmentTray";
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
  const files = useAttachmentDrafts();
  const [problem, setProblem] = useState("");
  const [dragging, setDragging] = useState(false);
  const canSend = !!text.trim() && !disabled && !!choice.selected && !files.uploading;

  const attach = (list: File[]) => setProblem(files.add(list));

  const submit = () => {
    if (!canSend || streaming) return;
    onSend({ text: text.trim(), attachments: files.attachments });
    setText("");
    setProblem("");
    files.clear();
  };

  const handleKey = (event: KeyboardEvent) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
  };

  const handlePick = (picked: FileList | null, input: HTMLInputElement) => {
    if (picked?.length) attach([...picked]);
    // Allows choosing the same file again.
    input.value = "";
  };

  const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes("Files");

  const handleDrop = (event: DragEvent) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    setDragging(false);
    attach([...event.dataTransfer.files]);
  };

  const handlePaste = (event: ClipboardEvent) => {
    const images = [...event.clipboardData.files].filter((item) => item.type.startsWith("image/"));
    if (images.length === 0) return;
    event.preventDefault();
    attach(images);
  };

  const shownError = problem || error;

  return (
    <div className="shrink-0 px-4 pb-4">
      <div
        className={`mx-auto flex max-w-3xl flex-col gap-2 rounded-xl ${
          dragging ? "outline-2 outline-offset-4 outline-ring outline-dashed" : ""
        }`}
        onDragOver={(event) => {
          if (!hasFiles(event)) return;
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={handleDrop}
      >
        {shownError ? (
          <div
            role="alert"
            className="rounded-lg border border-destructive px-2.5 py-2 text-destructive"
          >
            {shownError}
          </div>
        ) : null}
        <AttachmentTray drafts={files.drafts} onRemove={files.remove} />
        <textarea
          aria-label="Message"
          rows={1}
          placeholder="Reply"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={handleKey}
          onPaste={handlePaste}
          className="min-h-[42px] max-h-32 w-full resize-none overflow-y-auto rounded-xl border border-border bg-card px-3 py-2.5 text-sm leading-5 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 [field-sizing:content]"
        />
        <div className="grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-1 sm:grid-cols-[1fr_auto_1fr]">
          <label className="relative inline-flex size-8 cursor-pointer items-center justify-center rounded-lg hover:bg-muted has-focus-visible:ring-2 has-focus-visible:ring-ring">
            <PaperclipIcon aria-hidden className="size-4" />
            <span className="sr-only">Attach images or files</span>
            <input
              type="file"
              multiple
              accept={ATTACHMENT_ACCEPT}
              className="absolute inset-0 size-full cursor-pointer opacity-0"
              onChange={(event) => handlePick(event.target.files, event.target)}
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
