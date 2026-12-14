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
import { useT } from "@/i18n";
import { messageText } from "@/utilities/message";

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

  const handleDelete = () =>
    remove.mutate(artifact.id, {
      onSettled: () => setMode("view"),
    });

  if (mode === "confirm") {
    return (
      <Card
        size="sm"
        role="alertdialog"
        aria-label={t("artifacts:deleteNamed", { title: artifact.title })}
        className="min-h-44 justify-center gap-3 px-(--card-spacing)"
      >
        <p className="font-medium">{t("artifacts:deleteTitle", { title: artifact.title })}</p>
        <p className="text-muted-foreground">
          {artifact.conversationCount > 0
            ? `${t("artifacts:deleteFromChats", { count: artifact.conversationCount })} `
            : ""}
          {t("artifacts:noUndo")}
        </p>
        <div className="flex gap-2">
          <Button
            variant="destructive"
            size="sm"
            disabled={remove.isPending}
            onClick={handleDelete}
          >
            {t("common:actions.delete")}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setMode("view")}>
            {t("common:actions.cancel")}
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
        <div className="relative z-10 flex shrink-0 items-center">
          <Button
            variant="ghost"
            size="icon-xs"
            aria-pressed={artifact.pinned}
            aria-label={t(artifact.pinned ? "artifacts:unpin" : "artifacts:pin", {
              title: artifact.title,
            })}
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
                  aria-label={t("chat:list.options", { title: artifact.title })}
                >
                  <DotsThreeIcon aria-hidden />
                </Button>
              }
            />
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={startRename}>
                <PencilSimpleIcon />
                {t("common:actions.rename")}
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onClick={() => setMode("confirm")}>
                <TrashIcon />
                {t("common:actions.delete")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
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
