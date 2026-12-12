import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
} from "react";
import {
  ArrowUpIcon,
  FileTextIcon,
  PaperclipIcon,
  QuotesIcon,
  StopIcon,
  XIcon,
} from "@phosphor-icons/react";
import type { ArtifactSummary } from "@/api/artifacts/models";
import type { ModelChoice, SendInput } from "@/app/Chat/models";
import { Button } from "@/components/Button";
import { useAttachmentDrafts } from "@/hooks/useAttachmentDrafts";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useArtifacts } from "@/queries/artifacts/list";
import { ATTACHMENT_ACCEPT } from "@/utilities/attachments";
import { askAboutSelection, useAskAiSelection } from "@/utilities/askAi";
import { AttachmentTray } from "./AttachmentTray";
import { MentionList } from "./MentionList";

const MAX_MENTION_OPTIONS = 6;

interface ComposerProps {
  streaming: boolean;
  disabled: boolean;
  error: string;
  /** The document the message is about; shown as a chip that can be taken off. */
  focus: { id: string; title: string } | null;
  onDropFocus: () => void;
  choice: ModelChoice;
  /** A taller box, for a chat with no messages yet. */
  tall?: boolean;
  /** First text in the box, such as a chosen suggestion (the parent re-keys to change it). */
  seed: string;
  onSend: (input: SendInput) => void;
  onStop: () => void;
}

export function Composer({
  streaming,
  disabled,
  error,
  focus,
  onDropFocus,
  choice,
  tall = false,
  seed,
  onSend,
  onStop,
}: ComposerProps) {
  const [text, setText] = useState(seed);
  const files = useAttachmentDrafts();
  const [problem, setProblem] = useState("");
  const [dragging, setDragging] = useState(false);
  const canSend = !!text.trim() && !disabled && !!choice.selected && !files.uploading;

  const textarea = useRef<HTMLTextAreaElement>(null);
  const selected = useAskAiSelection();
  // a passage chosen with "Ask AI" counts while its document is the one the message is about
  const selection = selected && focus && selected.artifactId === focus.id ? selected : null;

  // asking about a passage is followed by typing the question
  useEffect(() => {
    if (selected) textarea.current?.focus();
  }, [selected]);
  const [caret, setCaret] = useState(seed.length);
  // the documents picked with @, whose names are in the text
  const [mentions, setMentions] = useState<{ id: string; title: string }[]>([]);
  const [activeOption, setActiveOption] = useState(0);
  // where the user closed the list with Escape, so it does not open again at the same "@"
  const [closedAt, setClosedAt] = useState<number | null>(null);

  // an "@" before the caret, at the start of a word, followed by the letters typed so far
  const trigger = /(^|\s)@([^\s@]*)$/.exec(text.slice(0, caret));
  const mentionStart = trigger ? caret - trigger[2].length - 1 : -1;
  const isMentioning = !!trigger && closedAt !== mentionStart;
  const mentionQuery = useDebouncedValue(trigger ? trigger[2] : "", 150);
  const found = useArtifacts(mentionQuery, isMentioning);
  const options = (found.data ?? []).slice(0, MAX_MENTION_OPTIONS);

  const attach = (list: File[]) => setProblem(files.add(list));

  const submit = () => {
    if (!canSend || streaming) return;
    const mentionedIds = mentions
      .filter((mention) => text.includes(`@${mention.title}`))
      .map((mention) => mention.id);
    onSend({
      text: text.trim(),
      attachments: files.attachments,
      mentionedIds: mentionedIds.length > 0 ? mentionedIds : undefined,
      selection: selection?.text,
    });
    askAboutSelection(null);
    setText("");
    setCaret(0);
    setMentions([]);
    setProblem("");
    files.clear();
  };

  const pickMention = (artifact: ArtifactSummary) => {
    const inserted = `@${artifact.title} `;
    const next = text.slice(0, mentionStart) + inserted + text.slice(caret);
    const position = mentionStart + inserted.length;
    setText(next);
    setCaret(position);
    setActiveOption(0);
    setMentions((current) =>
      current.some((mention) => mention.id === artifact.id)
        ? current
        : [...current, { id: artifact.id, title: artifact.title }],
    );
    // the box is re-rendered with the new text first; then the caret goes after the name
    requestAnimationFrame(() => textarea.current?.setSelectionRange(position, position));
  };

  const handleKey = (event: KeyboardEvent) => {
    if (isMentioning) {
      if (event.key === "Escape") {
        event.preventDefault();
        setClosedAt(mentionStart);
        return;
      }
      if (options.length > 0 && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : -1;
        setActiveOption((current) => (current + step + options.length) % options.length);
        return;
      }
      if (options.length > 0 && (event.key === "Enter" || event.key === "Tab")) {
        event.preventDefault();
        pickMention(options[Math.min(activeOption, options.length - 1)]);
        return;
      }
    }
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
        {focus ? (
          <div className="flex w-fit max-w-full items-center gap-1 rounded-lg bg-muted py-1 pr-1 pl-2 text-xs">
            <FileTextIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate">
              Editing: <span className="font-medium">{focus.title}</span>
            </span>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`Do not edit ${focus.title}`}
              onClick={onDropFocus}
            >
              <XIcon aria-hidden />
            </Button>
          </div>
        ) : null}
        {selection ? (
          <div className="flex w-fit max-w-full items-center gap-1 rounded-lg bg-muted py-1 pr-1 pl-2 text-xs">
            <QuotesIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate italic">{selection.text.replace(/\s+/g, " ")}</span>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Remove the selected passage"
              onClick={() => askAboutSelection(null)}
            >
              <XIcon aria-hidden />
            </Button>
          </div>
        ) : null}
        <div className="relative">
          {isMentioning ? (
            <MentionList
              items={options}
              activeIndex={Math.min(activeOption, Math.max(options.length - 1, 0))}
              loading={found.isFetching}
              onPick={pickMention}
            />
          ) : null}
          <textarea
            ref={textarea}
            aria-label="Message"
            rows={1}
            placeholder="Reply"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setCaret(event.target.selectionStart);
              setActiveOption(0);
            }}
            onSelect={(event) => setCaret(event.currentTarget.selectionStart)}
            onKeyDown={handleKey}
            onPaste={handlePaste}
            className={`${tall ? "min-h-28" : "min-h-[42px]"} max-h-48 w-full resize-none overflow-y-auto rounded-xl border border-border bg-card px-3 py-2.5 text-sm leading-5 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 [field-sizing:content]`}
          />
        </div>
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
