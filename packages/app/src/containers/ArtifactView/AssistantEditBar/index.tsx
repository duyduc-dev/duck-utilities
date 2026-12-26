import { useQueryClient } from "@tanstack/react-query";
import { ArrowUUpLeftIcon, XIcon } from "@phosphor-icons/react";
import type { Artifact } from "@/api/artifacts/models";
import { Button } from "@duckutils/ui-kit/components/Button";
import { artifactKey } from "@/queries/artifacts/service";
import { useRestoreArtifact } from "@/queries/artifacts/restore";
import { flushArtifact } from "@/utilities/artifactSessions";
import type { AssistantEdit } from "../models";
import { useT } from "@/i18n";
import { messageText } from "@/utilities/message";

interface AssistantEditBarProps {
  artifact: Artifact;
  edit: AssistantEdit;
  /** The document went back to the version before the assistant's change. */
  onUndone: () => void;
  onDismiss: () => void;
}

/** "Updated by the assistant · Undo", shown while the document is still the assistant's version. */
export function AssistantEditBar({ artifact, edit, onUndone, onDismiss }: AssistantEditBarProps) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const restore = useRestoreArtifact();

  async function handleUndo() {
    // what is typed is saved first; if that made a newer version, the assistant's change is no longer the last one
    const saved = await flushArtifact(artifact.id);
    const latest = queryClient.getQueryData<Artifact>(artifactKey(artifact.id));
    if (!saved || !latest || latest.version !== edit.versionAfter) {
      onDismiss();
      return;
    }

    restore.mutate(
      { id: artifact.id, version: edit.versionBefore, expectedVersion: latest.version },
      { onSuccess: onUndone },
    );
  }

  return (
    <div className="mx-3 mt-2 flex shrink-0 items-center justify-between gap-2 rounded-2xl border border-edge bg-card px-4 py-1.5 text-xs">
      <span role="status">
        {restore.error
          ? `${t("artifacts:undoFailed")} ${messageText(restore.error.message, t)}`
          : t("artifacts:updatedByAssistant")}
      </span>
      <div className="flex shrink-0 items-center gap-1">
        <Button
          size="xs"
          variant="outline"
          disabled={restore.isPending}
          onClick={() => void handleUndo()}
        >
          <ArrowUUpLeftIcon aria-hidden />
          {t("artifacts:undo")}
        </Button>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={t("common:actions.dismiss")}
          onClick={onDismiss}
        >
          <XIcon aria-hidden />
        </Button>
      </div>
    </div>
  );
}
