import { useState } from "react";
import { CheckIcon, CopyIcon, FileTextIcon, PencilSimpleIcon } from "@phosphor-icons/react";
import type { ChatMessage } from "@/api/chat/models";
import { Button } from "@/components/Button";
import { useCopy } from "@/hooks/useCopy";

interface UserMessageProps {
  message: ChatMessage;
  busy: boolean;
  onEdit: (messageId: string, text: string) => void;
}

export function UserMessage({ message, busy, onEdit }: UserMessageProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const { copied, copy } = useCopy();

  const handleSave = () => {
    const text = draft?.trim();
    if (!text) return;
    setDraft(null);
    onEdit(message.id, text);
  };

  if (draft !== null) {
    return (
      <div className="flex flex-col gap-2 rounded-2xl bg-card p-3 ring-1 ring-foreground">
        <textarea
          aria-label="Edit your message"
          rows={2}
          autoFocus
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          className="w-full resize-none bg-transparent text-sm leading-relaxed outline-none"
        />
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="lg" onClick={() => setDraft(null)}>
            Cancel
          </Button>
          <Button size="lg" disabled={!draft.trim()} onClick={handleSave}>
            Save and send
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-end gap-1">
      {message.attachment ? (
        <span className="inline-flex max-w-[85%] items-center gap-2 rounded-lg bg-muted px-2 py-1">
          <FileTextIcon aria-hidden className="size-3.5 shrink-0" />
          <span className="truncate">{message.attachment.name}</span>
        </span>
      ) : null}
      <div className="max-w-[85%] rounded-2xl bg-muted px-3.5 py-2.5 leading-relaxed wrap-anywhere whitespace-pre-wrap">
        {message.content}
      </div>
      <div className="-mr-2 flex gap-1">
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground"
          onClick={() => copy(message.content)}
        >
          {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
          {copied ? "Copied" : "Copy"}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground"
          disabled={busy}
          onClick={() => setDraft(message.content)}
        >
          <PencilSimpleIcon aria-hidden />
          Edit
        </Button>
      </div>
    </div>
  );
}
