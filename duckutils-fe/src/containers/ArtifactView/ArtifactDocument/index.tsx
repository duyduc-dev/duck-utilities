import { lazy, Suspense } from "react";
import { Skeleton } from "@/components/Skeleton";
import { DocumentPage } from "@/containers/DocumentPage";
import { Markdown } from "@/containers/Markdown";
import type { Artifact, PageSettings } from "@/api/artifacts/models";
import type { FormatSlot } from "@/containers/ArtifactEditor/models";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n";
import { ArtifactTitle } from "../ArtifactHeader/ArtifactTitle";
import type { ArtifactMode, ArtifactViewVariant } from "../models";

const ArtifactEditing = lazy(() =>
  import("../ArtifactEditing").then((module) => ({ default: module.ArtifactEditing })),
);

interface ArtifactDocumentProps {
  artifact: Artifact;
  settings: PageSettings;
  variant: ArtifactViewVariant;
  mode: ArtifactMode;
  /** A new number starts the editor again. */
  editorKey: number;
  formatSlot: FormatSlot;
  onAskAi?: (text: string) => void;
}

/** The document itself, read or edited, on the grey desk the sheet of paper lies on. */
export function ArtifactDocument({
  artifact,
  settings,
  variant,
  mode,
  editorKey,
  formatSlot,
  onAskAi,
}: ArtifactDocumentProps) {
  const { t } = useT();

  return (
    <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto bg-muted [--surface:var(--muted)] dark:bg-background dark:[--surface:var(--background)]">
      <article className={variant === "page" ? "w-full pt-4" : ""}>
        {variant === "page" ? (
          <h1
            className={cn("mx-auto px-2", settings.pageWidth === "a4" ? "max-w-[210mm]" : "w-full")}
          >
            <ArtifactTitle
              artifact={artifact}
              className="w-full px-2 py-1.5 text-base font-semibold"
            />
          </h1>
        ) : null}
        {mode === "editing" ? (
          <Suspense
            fallback={<Skeleton className="m-6 h-48" aria-label={t("artifacts:loadingOne")} />}
          >
            <ArtifactEditing
              key={editorKey}
              artifact={artifact}
              formatSlot={formatSlot}
              onAskAi={onAskAi}
            />
          </Suspense>
        ) : (
          <DocumentPage settings={settings}>
            <Markdown captions className="document-body">
              {artifact.contentText}
            </Markdown>
          </DocumentPage>
        )}
      </article>
    </div>
  );
}
