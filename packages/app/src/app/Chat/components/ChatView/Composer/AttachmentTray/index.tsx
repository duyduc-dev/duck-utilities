import { FileTextIcon, WarningCircleIcon, XIcon } from "@phosphor-icons/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import type { AttachmentDraft } from "@/hooks/useAttachmentDrafts";
import { formatSize } from "@/utilities/attachments";
import { useT } from "@/i18n";
import { messageText } from "@/utilities/message";

interface AttachmentTrayProps {
  drafts: AttachmentDraft[];
  onRemove: (key: string) => void;
}

function Draft({ draft, onRemove }: { draft: AttachmentDraft; onRemove: (key: string) => void }) {
  const { t, language } = useT();
  const failed = draft.status === "error";
  const uploading = draft.status === "uploading";
  const percent = Math.round(draft.progress * 100);
  const state = failed
    ? messageText(draft.error ?? "chat:attachment.uploadFailed", t)
    : uploading
      ? `${percent}%`
      : "";

  return (
    <li
      className={`relative flex h-14 items-center gap-2 overflow-hidden rounded-lg border bg-card pr-8 ${
        failed ? "border-destructive" : "border-border"
      } ${draft.previewUrl ? "pl-0" : "pl-2"}`}
    >
      {draft.previewUrl ? (
        <img
          src={draft.previewUrl}
          alt=""
          className={`size-14 shrink-0 object-cover ${uploading ? "opacity-60" : ""}`}
        />
      ) : (
        <FileTextIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
      )}
      <div className="flex min-w-0 max-w-40 flex-col text-xs">
        <span className="truncate font-medium">{draft.file.name}</span>
        <span className={`truncate ${failed ? "text-destructive" : "text-muted-foreground"}`}>
          {failed ? <WarningCircleIcon aria-hidden className="mr-1 inline size-3" /> : null}
          {state || formatSize(draft.file.size, language)}
        </span>
      </div>
      {uploading ? (
        <div
          role="progressbar"
          aria-label={t("chat:attachment.uploading", { name: draft.file.name })}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="absolute inset-x-0 bottom-0 h-0.5 bg-muted"
        >
          <div
            className="h-full bg-foreground transition-[width]"
            style={{ width: `${percent}%` }}
          />
        </div>
      ) : null}
      <Button
        variant="ghost"
        size="icon-xs"
        className="absolute top-1 right-1"
        aria-label={t("chat:attachment.remove", { name: draft.file.name })}
        onClick={() => onRemove(draft.key)}
      >
        <XIcon aria-hidden />
      </Button>
    </li>
  );
}

export function AttachmentTray({ drafts, onRemove }: AttachmentTrayProps) {
  const { t } = useT();
  if (drafts.length === 0) return null;
  return (
    <ul aria-label={t("chat:attachment.list")} className="flex flex-wrap gap-2">
      {drafts.map((draft) => (
        <Draft key={draft.key} draft={draft} onRemove={onRemove} />
      ))}
    </ul>
  );
}
