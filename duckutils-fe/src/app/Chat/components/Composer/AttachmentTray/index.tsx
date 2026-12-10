import { FileTextIcon, WarningCircleIcon, XIcon } from "@phosphor-icons/react";
import { Button } from "@/components/Button";
import type { AttachmentDraft } from "@/hooks/useAttachmentDrafts";
import { formatSize } from "@/utilities/attachments";

interface AttachmentTrayProps {
  drafts: AttachmentDraft[];
  onRemove: (key: string) => void;
}

function Draft({ draft, onRemove }: { draft: AttachmentDraft; onRemove: (key: string) => void }) {
  const failed = draft.status === "error";
  const uploading = draft.status === "uploading";
  const percent = Math.round(draft.progress * 100);
  const state = failed ? (draft.error ?? "Upload failed.") : uploading ? `${percent}%` : "";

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
          {state || formatSize(draft.file.size)}
        </span>
      </div>
      {uploading ? (
        <div
          role="progressbar"
          aria-label={`Uploading ${draft.file.name}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="absolute inset-x-0 bottom-0 h-0.5 bg-muted"
        >
          <div className="h-full bg-foreground transition-[width]" style={{ width: `${percent}%` }} />
        </div>
      ) : null}
      <Button
        variant="ghost"
        size="icon-xs"
        className="absolute top-1 right-1"
        aria-label={`Remove ${draft.file.name}`}
        onClick={() => onRemove(draft.key)}
      >
        <XIcon aria-hidden />
      </Button>
    </li>
  );
}

export function AttachmentTray({ drafts, onRemove }: AttachmentTrayProps) {
  if (drafts.length === 0) return null;
  return (
    <ul aria-label="Attachments" className="flex flex-wrap gap-2">
      {drafts.map((draft) => (
        <Draft key={draft.key} draft={draft} onRemove={onRemove} />
      ))}
    </ul>
  );
}
