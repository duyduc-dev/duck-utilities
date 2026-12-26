import { useQueryClient } from "@tanstack/react-query";
import type { Artifact } from "@/api/artifacts/models";
import { Skeleton } from "@duckutils/ui-kit/components/Skeleton";
import { useRestoreArtifact } from "@/queries/artifacts/restore";
import { artifactKey } from "@/queries/artifacts/service";
import { useArtifactVersions } from "@/queries/artifacts/versions";
import { flushArtifact } from "@/utilities/artifactSessions";
import { useT } from "@/i18n";
import { messageText } from "@/utilities/message";
import { VersionItem } from "./VersionItem";

interface VersionListProps {
  artifact: Artifact;
  /** The document went back to an earlier version: an open editor starts again from it. */
  onRestored: () => void;
}

export function VersionList({ artifact, onRestored }: VersionListProps) {
  const { t } = useT();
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
          <VersionItem
            key={item.version}
            item={item}
            current={item.version === artifact.version}
            restoring={restore.isPending}
            onRestore={handleRestore}
          />
        ))}
      </ul>
    </>
  );
}
