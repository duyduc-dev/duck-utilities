import { useState } from "react";
import { CheckIcon, CopyIcon, PencilSimpleIcon } from "@phosphor-icons/react";
import type { ChatMessage } from "@/api/chat/models";
import { Button } from "@duckutils/ui-kit/components/Button";
import { useCopy } from "@/hooks/useCopy";
import { MessageTime } from "@/app/Chat/components/ChatView/MessageList/MessageTime";
import { AttachmentGrid } from "./AttachmentGrid";
import { useT } from "@/i18n";

interface UserMessageProps {
  message: ChatMessage;
  busy: boolean;
  onEdit: (messageId: string, text: string) => void;
}

export function UserMessage({ message, busy, onEdit }: UserMessageProps) {
  const { t } = useT();
  const [draft, setDraft] = useState<string | null>(null);
  const { copied, copy } = useCopy();
  const attachments = message.attachments ?? [];

  const handleSave = () => {
    const text = draft?.trim();
    if (!text) return;
    setDraft(null);
    onEdit(message.id, text);
  };

  if (draft !== null) {
    return (
      <div className="flex flex-col gap-2 rounded-3xl border border-edge bg-bubble p-3 shadow-[var(--highlight)] ring-1 ring-ring">
        <textarea
          aria-label={t("chat:messages.edit")}
          rows={2}
          autoFocus
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          className="w-full resize-none bg-transparent text-chat outline-none"
        />
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="lg" onClick={() => setDraft(null)}>
            {t("common:actions.cancel")}
          </Button>
          <Button size="lg" disabled={!draft.trim()} onClick={handleSave}>
            {t("chat:messages.saveAndSend")}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-end gap-1">
      {attachments.length > 0 ? <AttachmentGrid attachments={attachments} /> : null}
      {/* a message of attachments alone has no text box */}
      {message.content ? (
        <div className="max-w-[82%] rounded-[22px] border border-edge bg-bubble px-[18px] py-[11px] text-chat shadow-[var(--highlight)] wrap-anywhere whitespace-pre-wrap">
          {message.content}
        </div>
      ) : null}
      <div className="-mr-2 flex items-center gap-1">
        <MessageTime createdAt={message.createdAt} />
        {message.content ? (
          <>
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground"
              onClick={() => copy(message.content)}
            >
              {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
              {copied ? t("common:actions.copied") : t("common:actions.copy")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground"
              disabled={busy}
              onClick={() => setDraft(message.content)}
            >
              <PencilSimpleIcon aria-hidden />
              {t("common:actions.edit")}
            </Button>
          </>
        ) : null}
      </div>
    </div>
  );
}
