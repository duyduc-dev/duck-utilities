import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ClockCounterClockwiseIcon } from "@phosphor-icons/react";
import type { Artifact } from "@/api/artifacts/models";
import { Button } from "@/components/Button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/Popover";
import { Skeleton } from "@/components/Skeleton";
import { useRestoreArtifact } from "@/queries/artifacts/restore";
import { artifactKey } from "@/queries/artifacts/service";
import { useArtifactVersions } from "@/queries/artifacts/versions";
import { flushArtifact } from "@/utilities/artifactSessions";
import { chatTitle, relativeTime } from "@/utilities/chat";
import { useT } from "@/i18n";
import { messageText } from "@/utilities/message";

interface ArtifactHistoryProps {
  artifact: Artifact;
  /** The document went back to an earlier version: an open editor starts again from it. */
  onRestored: () => void;
}

function VersionList({ artifact, onRestored }: ArtifactHistoryProps) {
  const { t, language } = useT();
  const queryClient = useQueryClient();
  const versions = useArtifactVersions(artifact.id);
  const restore = useRestoreArtifact();

  async function handleRestore(version: number) {
    // what is typed is saved first, so the restore goes on top of it and nothing typed is lost
    const saved = await flushArtifact(artifact.id);
    const latest = queryClient.getQueryData<Artifact>(artifactKey(artifact.id));
    if (!saved || !latest) return;

    restore.mutate(
      { id: artifact.id, version, expectedVersion: latest.version },
      { onSuccess: onRestored },
    );
  }

  if (versions.isPending)
    return <Skeleton className="m-1 h-16" aria-label={t("jobs:history.loading")} />;
  if (versions.error) {
    return (
      <p role="alert" className="px-2 py-1 text-destructive">
        {t("artifacts:history.failed")} {messageText(versions.error.message, t)}
      </p>
    );
  }

  return (
    <>
      <p className="px-2 pb-1 text-[11px] text-muted-foreground">{t("artifacts:history.note")}</p>
      {restore.error ? (
        <p role="alert" className="px-2 pb-1 text-destructive">
          {t("artifacts:history.restoreFailed")} {messageText(restore.error.message, t)}
        </p>
      ) : null}
      <ul className="max-h-72 overflow-y-auto">
        {versions.data.map((item) => (
          <li key={item.version} className="flex items-center gap-2 rounded-md px-2 py-1.5">
            <div className="min-w-0 flex-1">
              <p className="truncate">
                {item.author === "user"
                  ? t("artifacts:history.you")
                  : t("admin:conversation.assistant")}
                {item.author === "assistant" && item.conversationId ? (
                  <>
                    {" · "}
                    <Link
                      to="/chat"
                      search={{ id: item.conversationId }}
                      className="underline-offset-2 hover:underline"
                    >
                      {chatTitle(item.conversationTitle ?? "", t)}
                    </Link>
                  </>
                ) : null}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {t("artifacts:history.version", { version: item.version })} ·{" "}
                {relativeTime(item.createdAt, t, language)}
              </p>
            </div>
            {item.version === artifact.version ? (
              <span className="shrink-0 text-[11px] text-muted-foreground">
                {t("artifacts:history.current")}
              </span>
            ) : (
              <Button
                size="xs"
                variant="outline"
                disabled={restore.isPending}
                onClick={() => void handleRestore(item.version)}
              >
                {t("artifacts:history.restore")}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

/** "History": who wrote each kept version, with the chat the assistant's came from, and Restore. */
export function ArtifactHistory({ artifact, onRestored }: ArtifactHistoryProps) {
  const { t } = useT();
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button variant="ghost" size="sm">
            <ClockCounterClockwiseIcon aria-hidden />
            <span className="@max-2xl:sr-only">{t("jobs:history.title")}</span>
          </Button>
        }
      />
      <PopoverContent align="end" className="flex w-80 flex-col p-1">
        <VersionList artifact={artifact} onRestored={onRestored} />
      </PopoverContent>
    </Popover>
  );
}
