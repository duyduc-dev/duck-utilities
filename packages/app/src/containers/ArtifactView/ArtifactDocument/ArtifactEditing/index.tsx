import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { Artifact } from "@/api/artifacts/models";
import { Button } from "@duckutils/ui-kit/components/Button";
import { Skeleton } from "@duckutils/ui-kit/components/Skeleton";
import type { EditorControls, FormatSlot } from "@/containers/ArtifactEditor/models";
import { useArtifact } from "@/queries/artifacts/detail";
import { registerArtifactSession } from "@/utilities/artifactSessions";
import { statusLabel } from "./service";
import { useAutosave } from "./useAutosave";
import { EditingBanner } from "./EditingBanner";
import { useT } from "@/i18n";
import { pageSettingsOf } from "@/utilities/pageSettings";

// the editor is a large chunk that only people who edit need
const ArtifactEditor = lazy(() =>
  import("@/containers/ArtifactEditor").then((module) => ({ default: module.ArtifactEditor })),
);

interface EditingSessionProps {
  /** The latest copy the screen knows; the editor itself starts from the copy it was opened with. */
  artifact: Artifact;
  onReload: () => void;
  onAskAi?: (text: string) => void;
  formatSlot: FormatSlot;
}

function EditingSession({ artifact, onReload, onAskAi, formatSlot }: EditingSessionProps) {
  const [assistantEdited, setAssistantEdited] = useState(false);
  const { t } = useT();
  const autosave = useAutosave(artifact.id, artifact.version);
  const { status, save, retry } = autosave;
  const controls = useRef<EditorControls | null>(null);

  function handleKeepMine() {
    setAssistantEdited(false);
    // saving goes on top of the assistant's version, which stays in the history
    autosave.keepMine(artifact.version);
    controls.current?.flush();
  }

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

  return (
    <div className="flex flex-col">
      {assistantEdited ? (
        <EditingBanner message={t("artifacts:changedByAssistant")} className="bg-card">
          <div className="flex shrink-0 gap-1">
            <Button size="sm" variant="outline" onClick={onReload}>
              {t("artifacts:useAssistant")}
            </Button>
            <Button size="sm" variant="ghost" onClick={handleKeepMine}>
              {t("artifacts:keepMine")}
            </Button>
          </div>
        </EditingBanner>
      ) : null}
      {status === "conflict" ? (
        <EditingBanner
          message={t("artifacts:conflict")}
          className="border-destructive/40 bg-destructive/10"
        >
          <Button size="sm" variant="outline" onClick={onReload}>
            {t("artifacts:loadLatest")}
          </Button>
        </EditingBanner>
      ) : null}
      {status === "error" ? (
        <EditingBanner message={t("artifacts:save.kept")}>
          <Button size="sm" variant="outline" onClick={retry}>
            {t("common:actions.tryAgain")}
          </Button>
        </EditingBanner>
      ) : null}
      <Suspense
        fallback={<Skeleton className="m-6 h-32" aria-label={t("artifacts:loadingEditor")} />}
      >
        <ArtifactEditor
          source={artifact}
          settings={pageSettingsOf(artifact.pageSettings)}
          status={statusLabel(status, t)}
          onChange={save}
          controlsRef={controls}
          onAskAi={onAskAi}
          artifactId={artifact.id}
          formatSlot={formatSlot}
        />
      </Suspense>
    </div>
  );
}

interface ArtifactEditingProps {
  artifact: Artifact;
  /** Called with the selected passage when the user chooses "Ask AI"; without it the button is not shown. */
  onAskAi?: (text: string) => void;
  formatSlot: FormatSlot;
}

export function ArtifactEditing({ artifact, onAskAi, formatSlot }: ArtifactEditingProps) {
  const [session, setSession] = useState(0);
  const query = useArtifact(artifact.id);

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
      formatSlot={formatSlot}
    />
  );
}
