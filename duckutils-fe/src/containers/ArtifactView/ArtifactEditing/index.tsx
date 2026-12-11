import { lazy, Suspense, useState } from "react";
import type { Artifact } from "@/api/artifacts/models";
import { Button } from "@/components/Button";
import { Skeleton } from "@/components/Skeleton";
import { useArtifact } from "@/queries/artifacts/detail";
import { statusLabel } from "./service";
import { useAutosave } from "./useAutosave";

// the editor is a large chunk that only people who edit need
const ArtifactEditor = lazy(() =>
  import("@/containers/ArtifactEditor").then((module) => ({ default: module.ArtifactEditor })),
);

interface EditingSessionProps {
  artifact: Artifact;
  onReload: () => void;
}

function EditingSession({ artifact, onReload }: EditingSessionProps) {
  const { status, save, retry } = useAutosave(artifact.id, artifact.version);

  return (
    <div className="flex flex-col">
      {status === "conflict" ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 border-b bg-destructive/10 px-4 py-2 text-xs"
        >
          <span>
            This document was changed somewhere else, so your latest edits were not saved.
          </span>
          <Button size="sm" variant="outline" onClick={onReload}>
            Load the latest
          </Button>
        </div>
      ) : null}
      {status === "error" ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 border-b px-4 py-2 text-xs"
        >
          <span>Could not save. Your edits are still here.</span>
          <Button size="sm" variant="outline" onClick={retry}>
            Try again
          </Button>
        </div>
      ) : null}
      <Suspense fallback={<Skeleton className="m-6 h-32" aria-label="Loading the editor" />}>
        <ArtifactEditor source={artifact} status={statusLabel(status)} onChange={save} />
      </Suspense>
    </div>
  );
}

interface ArtifactEditingProps {
  artifact: Artifact;
}

export function ArtifactEditing({ artifact }: ArtifactEditingProps) {
  const query = useArtifact(artifact.id);
  const [session, setSession] = useState(0);

  async function handleReload() {
    await query.refetch();
    setSession((current) => current + 1);
  }

  return <EditingSession key={session} artifact={query.data ?? artifact} onReload={handleReload} />;
}
