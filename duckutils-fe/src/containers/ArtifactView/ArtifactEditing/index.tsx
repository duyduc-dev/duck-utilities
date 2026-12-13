import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { Artifact } from "@/api/artifacts/models";
import { Button } from "@/components/Button";
import { Skeleton } from "@/components/Skeleton";
import type { EditorControls } from "@/containers/ArtifactEditor/models";
import { useArtifact } from "@/queries/artifacts/detail";
import { registerArtifactSession } from "@/utilities/artifactSessions";
import { statusLabel } from "./service";
import { useAutosave } from "./useAutosave";
import { useT } from "@/i18n";

// the editor is a large chunk that only people who edit need
const ArtifactEditor = lazy(() =>
  import("@/containers/ArtifactEditor").then((module) => ({ default: module.ArtifactEditor })),
);

interface EditingSessionProps {
  /** The latest copy the screen knows; the editor itself starts from the copy it was opened with. */
  artifact: Artifact;
  onReload: () => void;
  onAskAi?: (text: string) => void;
}

function EditingSession({ artifact, onReload, onAskAi }: EditingSessionProps) {
  const { t } = useT();
  const autosave = useAutosave(artifact.id, artifact.version);
  const { status, save, retry } = autosave;
  const controls = useRef<EditorControls | null>(null);
  const [assistantEdited, setAssistantEdited] = useState(false);

  // the chat saves what is typed before it sends a message, and tells us when the assistant changed the document
  useEffect(
    () =>
      registerArtifactSession(artifact.id, {
        flush: async () => {
          controls.current?.flush();
          return autosave.settled();
        },
        onAssistantEdit: () => {
          const hasUnsaved = controls.current?.isDirty() || autosave.hasUnsaved();
          // nothing typed is at risk: show the assistant's version at once
          if (hasUnsaved) setAssistantEdited(true);
          else onReload();
        },
      }),
    [artifact.id, autosave, onReload],
  );

  function handleKeepMine() {
    setAssistantEdited(false);
    // saving goes on top of the assistant's version, which stays in the history
    autosave.keepMine(artifact.version);
    controls.current?.flush();
  }

  return (
    <div className="flex flex-col">
      {assistantEdited ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 border-b bg-muted px-4 py-2 text-xs"
        >
          <span>{t("artifacts:changedByAssistant")}</span>
          <div className="flex shrink-0 gap-1">
            <Button size="sm" variant="outline" onClick={onReload}>
              {t("artifacts:useAssistant")}
            </Button>
            <Button size="sm" variant="ghost" onClick={handleKeepMine}>
              {t("artifacts:keepMine")}
            </Button>
          </div>
        </div>
      ) : null}
      {status === "conflict" ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 border-b bg-destructive/10 px-4 py-2 text-xs"
        >
          <span>{t("artifacts:conflict")}</span>
          <Button size="sm" variant="outline" onClick={onReload}>
            {t("artifacts:loadLatest")}
          </Button>
        </div>
      ) : null}
      {status === "error" ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 border-b px-4 py-2 text-xs"
        >
          <span>{t("artifacts:save.kept")}</span>
          <Button size="sm" variant="outline" onClick={retry}>
            {t("common:actions.tryAgain")}
          </Button>
        </div>
      ) : null}
      <Suspense
        fallback={<Skeleton className="m-6 h-32" aria-label={t("artifacts:loadingEditor")} />}
      >
        <ArtifactEditor
          source={artifact}
          status={statusLabel(status, t)}
          onChange={save}
          controlsRef={controls}
          onAskAi={onAskAi}
          artifactId={artifact.id}
        />
      </Suspense>
    </div>
  );
}

interface ArtifactEditingProps {
  artifact: Artifact;
  /** Called with the selected passage when the user chooses "Ask AI"; without it the button is not shown. */
  onAskAi?: (text: string) => void;
}

export function ArtifactEditing({ artifact, onAskAi }: ArtifactEditingProps) {
  const query = useArtifact(artifact.id);
  const [session, setSession] = useState(0);

  async function handleReload() {
    await query.refetch();
    setSession((current) => current + 1);
  }

  return (
    <EditingSession
      key={session}
      artifact={query.data ?? artifact}
      onReload={handleReload}
      onAskAi={onAskAi}
    />
  );
}
