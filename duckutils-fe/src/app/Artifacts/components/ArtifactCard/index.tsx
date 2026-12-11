import { useState, type KeyboardEvent } from "react";
import { Link } from "@tanstack/react-router";
import {
  DotsThreeIcon,
  FileTextIcon,
  PencilSimpleIcon,
  PushPinIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import type { ArtifactSummary } from "@/api/artifacts/models";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/DropdownMenu";
import { Input } from "@/components/Input";
import { useDeleteArtifact } from "@/queries/artifacts/remove";
import { useUpdateArtifact } from "@/queries/artifacts/update";
import { relativeTime } from "@/utilities/chat";
import { previewText } from "../../service";

interface ArtifactCardProps {
  artifact: ArtifactSummary;
}

type Mode = "view" | "rename" | "confirm";

export function ArtifactCard({ artifact }: ArtifactCardProps) {
  const [mode, setMode] = useState<Mode>("view");
  const [title, setTitle] = useState(artifact.title);
  const update = useUpdateArtifact();
  const remove = useDeleteArtifact();

  const preview = previewText(artifact.preview);
  const lastSeen = artifact.lastOpenedAt
    ? `Opened ${relativeTime(artifact.lastOpenedAt)}`
    : `Edited ${relativeTime(artifact.updatedAt)}`;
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

  const handleDelete = () =>
    remove.mutate(artifact.id, {
      onSettled: () => setMode("view"),
    });

  if (mode === "confirm") {
    return (
      <Card
        size="sm"
        role="alertdialog"
        aria-label={`Delete ${artifact.title}`}
        className="min-h-44 justify-center gap-3 px-(--card-spacing)"
      >
        <p className="font-medium">Delete “{artifact.title}”?</p>
        <p className="text-muted-foreground">
          {artifact.conversationCount > 0
            ? `It will also disappear from ${artifact.conversationCount} ${artifact.conversationCount === 1 ? "chat" : "chats"}. `
            : ""}
          This cannot be undone.
        </p>
        <div className="flex gap-2">
          <Button variant="destructive" size="sm" disabled={remove.isPending} onClick={handleDelete}>
            Delete
          </Button>
          <Button variant="outline" size="sm" onClick={() => setMode("view")}>
            Cancel
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <Card size="sm" className="relative min-h-44 transition-colors hover:bg-muted/40">
      <div className="flex items-center gap-2 px-(--card-spacing)">
        <FileTextIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        {mode === "rename" ? (
          <Input
            aria-label="Document title"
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
            className="min-w-0 flex-1 truncate text-sm font-medium outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring"
          >
            {artifact.title}
          </Link>
        )}
        <div className="relative z-10 flex shrink-0 items-center">
          <Button
            variant="ghost"
            size="icon-xs"
            aria-pressed={artifact.pinned}
            aria-label={artifact.pinned ? `Unpin ${artifact.title}` : `Pin ${artifact.title}`}
            disabled={update.isPending}
            onClick={togglePin}
          >
            <PushPinIcon aria-hidden weight={artifact.pinned ? "fill" : "regular"} />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Options for ${artifact.title}`}
                >
                  <DotsThreeIcon aria-hidden />
                </Button>
              }
            />
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={startRename}>
                <PencilSimpleIcon />
                Rename
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onClick={() => setMode("confirm")}>
                <TrashIcon />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <p className="line-clamp-5 px-(--card-spacing) break-words text-muted-foreground">
        {preview || "Empty document"}
      </p>

      <div className="mt-auto flex flex-wrap gap-x-2 px-(--card-spacing) text-[11px] text-muted-foreground">
        <span>{lastSeen}</span>
        {artifact.conversationCount > 0 ? (
          <span>
            Used in {artifact.conversationCount} {artifact.conversationCount === 1 ? "chat" : "chats"}
          </span>
        ) : null}
      </div>

      {failure ? (
        <p role="alert" className="px-(--card-spacing) text-destructive">
          {failure.message}
        </p>
      ) : null}
    </Card>
  );
}
