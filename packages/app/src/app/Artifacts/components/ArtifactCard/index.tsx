import { useState, type KeyboardEvent } from "react";
import { Link } from "@tanstack/react-router";
import { FileTextIcon } from "@phosphor-icons/react";
import type { ArtifactSummary } from "@/api/artifacts/models";
import { Card } from "@duckutils/ui-kit/components/Card";
import { Input } from "@duckutils/ui-kit/components/Input";
import { useDeleteArtifact } from "@/queries/artifacts/remove";
import { useUpdateArtifact } from "@/queries/artifacts/update";
import { relativeTime } from "@/utilities/chat";
import { previewText } from "@/app/Artifacts/service";
import { useT } from "@/i18n";
import { messageText } from "@/utilities/message";
import { CardActions } from "./CardActions";
import { DeleteConfirm } from "./DeleteConfirm";

interface ArtifactCardProps {
  artifact: ArtifactSummary;
}

type Mode = "view" | "rename" | "confirm";

export function ArtifactCard({ artifact }: ArtifactCardProps) {
  const { t, language } = useT();
  const [mode, setMode] = useState<Mode>("view");
  const [title, setTitle] = useState(artifact.title);
  const update = useUpdateArtifact();
  const remove = useDeleteArtifact();

  const preview = previewText(artifact.preview);
  // inside a sentence the time starts with a small letter, which Vietnamese does not give it
  const seenAt = relativeTime(artifact.lastOpenedAt ?? artifact.updatedAt, t, language);
  const lastSeen = t(artifact.lastOpenedAt ? "artifacts:opened" : "artifacts:edited", {
    when: seenAt.toLocaleLowerCase(language),
  });
  const failure = update.error ?? remove.error;

  const startRename = () => {
    setTitle(artifact.title);
    setMode("rename");
  };

  const saveRename = () => {
    const next = title.trim();
    setMode("view");
    if (next && next !== artifact.title) update.mutate({ id: artifact.id, title: next });
  };

  const handleKey = (event: KeyboardEvent) => {
    if (event.key === "Enter") saveRename();
    if (event.key === "Escape") setMode("view");
  };

  const togglePin = () => update.mutate({ id: artifact.id, pinned: !artifact.pinned });

  const handleAskDelete = () => setMode("confirm");

  const handleCancel = () => setMode("view");

  const handleDelete = () =>
    remove.mutate(artifact.id, {
      onSettled: () => setMode("view"),
    });

  if (mode === "confirm") {
    return (
      <DeleteConfirm
        artifact={artifact}
        isPending={remove.isPending}
        onDelete={handleDelete}
        onCancel={handleCancel}
      />
    );
  }

  return (
    <Card size="sm" className="relative min-h-44 transition-colors hover:bg-muted/40">
      <div className="flex items-center gap-2 px-(--card-spacing)">
        <FileTextIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        {mode === "rename" ? (
          <Input
            aria-label={t("artifacts:title")}
            autoFocus
            value={title}
            maxLength={255}
            onChange={(event) => setTitle(event.target.value)}
            onKeyDown={handleKey}
            onBlur={saveRename}
            className="relative z-10 flex-1"
          />
        ) : (
          // the link covers the whole card; the buttons beside it sit above it
          <Link
            to="/artifacts/$id"
            params={{ id: artifact.id }}
            className="min-w-0 flex-1 truncate text-title font-medium outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring"
          >
            {artifact.title}
          </Link>
        )}
        <CardActions
          artifact={artifact}
          isPinPending={update.isPending}
          onTogglePin={togglePin}
          onRename={startRename}
          onDelete={handleAskDelete}
        />
      </div>

      <p className="line-clamp-5 px-(--card-spacing) break-words text-muted-foreground">
        {preview || t("artifacts:emptyDocument")}
      </p>

      <div className="mt-auto flex flex-wrap gap-x-2 px-(--card-spacing) text-[11px] text-muted-foreground">
        <span>{lastSeen}</span>
        {artifact.conversationCount > 0 ? (
          <span>{t("artifacts:usedIn", { count: artifact.conversationCount })}</span>
        ) : null}
      </div>

      {failure ? (
        <p role="alert" className="px-(--card-spacing) text-destructive">
          {messageText(failure.message, t)}
        </p>
      ) : null}
    </Card>
  );
}
