import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
  type Ref,
} from "react";
import { FileTextIcon, QuotesIcon } from "@phosphor-icons/react";
import type { ArtifactSummary } from "@/api/artifacts/models";
import type { LimitReached } from "@/api/usage/models";
import type { ModelChoice, SendInput } from "@/app/Chat/models";
import { useAttachmentDrafts, type AttachmentDraft } from "@/hooks/useAttachmentDrafts";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useArtifacts } from "@/queries/artifacts/list";
import { askAboutSelection, useAskAiSelection, type AskAiSelection } from "@/utilities/askAi";
import { readDraft, saveDraft } from "@/utilities/draft";
import type { BrowserConnection } from "@/hooks/useBrowserConnection";
import { AttachmentTray } from "./AttachmentTray";
import { BrowserStatus } from "./BrowserStatus";
import { MentionList } from "./MentionList";
import { ComposerError } from "./ComposerError";
import { ComposerToolbar } from "./ComposerToolbar";
import { ContextChip } from "./ContextChip";
import { UsageNotice } from "./UsageNotice";
import type { ComposerHandle, Mention } from "./models";
import { findMentionTrigger, hasFiles, insertMention, mentionedIdsIn } from "./service";
import { useT } from "@/i18n";
import { messageText, type Message } from "@/utilities/message";

const MAX_MENTION_OPTIONS = 6;

interface ComposerProps {
  ref?: Ref<ComposerHandle>;
  /** The used-up limit that refused the last message. */
  limit: LimitReached | null;
  streaming: boolean;
  disabled: boolean;
  error: Message;
  onRetryError?: () => void;
  /** The document the message is about; shown as a chip that can be taken off. */
  focus: { id: string; title: string } | null;
  onDropFocus: () => void;
  choice: ModelChoice;
  browser: BrowserConnection;
  /** A taller box, for a chat with no messages yet. */
  tall?: boolean;
  /** First text in the box, such as a chosen suggestion (the parent re-keys to change it). */
  seed: string;
  onSend: (input: SendInput) => void;
  onStop: () => void;
  onUploadingChange: (uploading: boolean) => void;
}

export function Composer({
  ref,
  limit,
  streaming,
  disabled,
  error,
  onRetryError,
  focus,
  onDropFocus,
  choice,
  browser,
  tall = false,
  seed,
  onSend,
  onStop,
  onUploadingChange,
}: ComposerProps) {
  const { t } = useT();
  // text left behind by a trip to the sign-in page comes back
  const [text, setText] = useState(() => seed || readDraft("typed") || readDraft("unsent"));
  // why chosen files were refused
  const [problems, setProblems] = useState<Message[]>([]);
  const [dragging, setDragging] = useState(false);
  const [caret, setCaret] = useState(text.length);
  // the documents picked with @, whose names are in the text
  const [mentions, setMentions] = useState<Mention[]>([]);
  const [activeOption, setActiveOption] = useState(0);
  // where the user closed the list with Escape, so it does not open again at the same "@"
  const [closedAt, setClosedAt] = useState<number | null>(null);

  const textarea = useRef<HTMLTextAreaElement>(null);
  const files = useAttachmentDrafts();
  const selected = useAskAiSelection();
  // a passage chosen with "Ask AI" counts while its document is the one the message is about
  const selection = selected && focus && selected.artifactId === focus.id ? selected : null;
  const trigger = findMentionTrigger(text, caret);
  const mentionStart = trigger?.start ?? -1;
  const isMentioning = !!trigger && closedAt !== mentionStart;
  const mentionQuery = useDebouncedValue(trigger?.query ?? "", 150);
  const found = useArtifacts(mentionQuery, isMentioning);
  const options = (found.data ?? []).slice(0, MAX_MENTION_OPTIONS);
  const canSend = !!text.trim() && !disabled && !!choice.selected && !files.uploading;
  const shownError = problems.length > 0 ? problems : error;

  const handleAttach = (list: File[]) => setProblems(files.add(list));

  /** A refused message comes back as it was, ahead of anything typed since. */
  const giveBack = (
    returned: string,
    drafts: AttachmentDraft[] = [],
    picked: Mention[] = [],
    passage: AskAiSelection | null = null,
  ) => {
    const next = text.trim() ? `${returned}\n\n${text}` : returned;
    // kept here too: the box may be gone by the time the refusal arrives
    saveDraft("typed", returned);
    saveDraft("unsent", "");
    setText((current) => (current.trim() ? `${returned}\n\n${current}` : returned));
    setCaret(next.length);
    setMentions((current) => [
      ...current,
      ...picked.filter((mention) => !current.some(({ id }) => id === mention.id)),
    ]);
    files.restore(drafts);
    if (passage) askAboutSelection(passage);
  };

  const handleSubmit = () => {
    if (!canSend || streaming) return;
    const sent = { text, drafts: files.drafts, mentions, passage: selection };
    onSend({
      text: text.trim(),
      attachments: files.attachments,
      mentionedIds: mentionedIdsIn(text, mentions),
      selection: selection?.text,
      onLimited: () => giveBack(sent.text, sent.drafts, sent.mentions, sent.passage),
    });
    askAboutSelection(null);
    setText("");
    setCaret(0);
    setMentions([]);
    setProblems([]);
    files.clear();
  };

  const handlePickMention = (artifact: ArtifactSummary) => {
    const next = insertMention(text, mentionStart, caret, artifact.title);
    setText(next.text);
    setCaret(next.position);
    setActiveOption(0);
    setMentions((current) =>
      current.some((mention) => mention.id === artifact.id)
        ? current
        : [...current, { id: artifact.id, title: artifact.title }],
    );
    // the box is re-rendered with the new text first; then the caret goes after the name
    requestAnimationFrame(() => textarea.current?.setSelectionRange(next.position, next.position));
  };

  const handleChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    setText(event.target.value);
    setCaret(event.target.selectionStart);
    setActiveOption(0);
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
        handlePickMention(options[Math.min(activeOption, options.length - 1)]);
        return;
      }
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      handleSubmit();
    }
  };

  const handleDragOver = (event: DragEvent) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    setDragging(true);
  };

  const handleDragLeave = (event: DragEvent) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
  };

  const handleDrop = (event: DragEvent) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    setDragging(false);
    handleAttach([...event.dataTransfer.files]);
  };

  const handlePaste = (event: ClipboardEvent) => {
    const images = [...event.clipboardData.files].filter((item) => item.type.startsWith("image/"));
    if (images.length === 0) return;
    event.preventDefault();
    handleAttach(images);
  };

  useImperativeHandle(ref, () => ({ giveBack: (returned) => giveBack(returned) }));
  useEffect(() => saveDraft("typed", text), [text]);
  useEffect(() => onUploadingChange(files.uploading), [files.uploading, onUploadingChange]);
  // asking about a passage is followed by typing the question
  useEffect(() => {
    if (selected) textarea.current?.focus();
  }, [selected]);

  return (
    <div className="shrink-0 px-4 pb-4">
      <div
        className={`mx-auto flex max-w-3xl flex-col gap-2 rounded-xl ${
          dragging ? "outline-2 outline-offset-4 outline-ring outline-dashed" : ""
        }`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <UsageNotice refused={limit} />
        {shownError ? (
          <ComposerError
            message={messageText(shownError, t)}
            onRetry={problems.length > 0 ? undefined : onRetryError}
          />
        ) : null}
        <BrowserStatus browser={browser} />
        <AttachmentTray drafts={files.drafts} onRemove={files.remove} />
        {focus ? (
          <ContextChip
            icon={<FileTextIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />}
            removeLabel={t("chat:composer.doNotEdit", { title: focus.title })}
            onRemove={onDropFocus}
          >
            <span className="truncate">
              {t("chat:composer.editing")} <span className="font-medium">{focus.title}</span>
            </span>
          </ContextChip>
        ) : null}
        {selection ? (
          <ContextChip
            icon={<QuotesIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />}
            removeLabel={t("chat:composer.removePassage")}
            onRemove={() => askAboutSelection(null)}
          >
            <span className="truncate italic">{selection.text.replace(/\s+/g, " ")}</span>
          </ContextChip>
        ) : null}
        <div className="relative">
          {isMentioning ? (
            <MentionList
              items={options}
              activeIndex={Math.min(activeOption, Math.max(options.length - 1, 0))}
              loading={found.isFetching}
              onPick={handlePickMention}
            />
          ) : null}
          <textarea
            ref={textarea}
            aria-label={t("chat:composer.message")}
            rows={1}
            placeholder={t("chat:composer.placeholder")}
            value={text}
            onChange={handleChange}
            onSelect={(event) => setCaret(event.currentTarget.selectionStart)}
            onKeyDown={handleKey}
            onPaste={handlePaste}
            className={`${tall ? "min-h-28" : "min-h-[42px]"} max-h-48 w-full resize-none overflow-y-auto rounded-xl border border-border bg-card px-3 py-2.5 text-sm leading-5 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 [field-sizing:content]`}
          />
        </div>
        <ComposerToolbar
          choice={choice}
          browserConnected={browser.connected}
          streaming={streaming}
          canSend={canSend}
          onAttach={handleAttach}
          onSend={handleSubmit}
          onStop={onStop}
        />
      </div>
    </div>
  );
}
