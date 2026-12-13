import { useState } from "react";
import { ApiError } from "@/lib/http";
import { Markdown } from "@/containers/Markdown";
import { Skeleton } from "@/components/Skeleton";
import { cn } from "@/lib/utils";
import { useArtifact } from "@/queries/artifacts/detail";
import { askAboutSelection } from "@/utilities/askAi";
import { ArtifactEditing } from "./ArtifactEditing";
import { ArtifactHeader } from "./ArtifactHeader";
import { ArtifactTitle } from "./ArtifactHeader/ArtifactTitle";
import { AssistantEditBar } from "./AssistantEditBar";
import type { ArtifactMode, ArtifactViewVariant, AssistantEdit } from "./models";
import { useT } from "@/i18n";
import { messageText } from "@/utilities/message";

interface ArtifactViewProps {
  id: string;
  variant: ArtifactViewVariant;
  /** For the panel: closes it. */
  onClose?: () => void;
  /** For the panel: the last change the assistant made, which Undo can take back. */
  assistantEdit?: AssistantEdit | null;
  onAssistantEditDone?: () => void;
}

export function ArtifactView({
  id,
  variant,
  onClose,
  assistantEdit,
  onAssistantEditDone,
}: ArtifactViewProps) {
  const { t } = useT();
  const artifact = useArtifact(id);
  const [mode, setMode] = useState<ArtifactMode>("viewing");
  // the editor starts again from the restored document
  const [undone, setUndone] = useState(0);

  if (artifact.isPending) {
    return (
      <div className="flex-1 p-6">
        <Skeleton className="h-32 w-full" aria-label={t("artifacts:loadingOne")} />
      </div>
    );
  }

  if (artifact.error) {
    const missing = artifact.error instanceof ApiError && artifact.error.httpStatus === 404;
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <p role="alert">
          {missing ? t("artifacts:notFound") : messageText(artifact.error.message, t)}
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ArtifactHeader
        artifact={artifact.data}
        variant={variant}
        mode={mode}
        onModeChange={setMode}
        onClose={onClose}
        onRestored={() => setUndone((count) => count + 1)}
      />
      {assistantEdit &&
      assistantEdit.artifactId === id &&
      artifact.data.version === assistantEdit.versionAfter ? (
        <AssistantEditBar
          artifact={artifact.data}
          edit={assistantEdit}
          onUndone={() => {
            setUndone((count) => count + 1);
            onAssistantEditDone?.();
          }}
          onDismiss={() => onAssistantEditDone?.()}
        />
      ) : null}
      <div
        className={cn(
          "min-h-0 flex-1 overflow-x-hidden overflow-y-auto",
          variant === "panel" ? "[--surface:var(--sidebar)]" : "[--surface:var(--background)]",
        )}
      >
        <article className={cn(variant === "page" ? "mx-auto w-full max-w-3xl py-10" : "")}>
          {variant === "page" ? (
            <h1 className="mb-6 px-4">
              <ArtifactTitle
                artifact={artifact.data}
                className="w-full px-2 py-1.5 text-base font-semibold"
              />
            </h1>
          ) : null}
          {mode === "editing" ? (
            <ArtifactEditing
              key={undone}
              artifact={artifact.data}
              // only beside a chat is there somewhere to send a selection to
              onAskAi={
                variant === "panel"
                  ? (text) => askAboutSelection({ artifactId: id, text })
                  : undefined
              }
            />
          ) : (
            <div className="px-6 py-2">
              <Markdown
                inlineDollarMath
                className="text-[13px] [&_h1]:text-base [&_h2]:text-[15px] [&_h3]:text-sm"
              >
                {artifact.data.contentText}
              </Markdown>
            </div>
          )}
        </article>
      </div>
    </div>
  );
}
