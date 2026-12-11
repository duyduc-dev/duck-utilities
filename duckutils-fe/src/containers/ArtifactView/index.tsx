import { useState } from "react";
import { ApiError } from "@/lib/http";
import { Markdown } from "@/containers/Markdown";
import { Skeleton } from "@/components/Skeleton";
import { cn } from "@/lib/utils";
import { useArtifact } from "@/queries/artifacts/detail";
import { ArtifactEditing } from "./ArtifactEditing";
import { ArtifactHeader } from "./ArtifactHeader";
import type { ArtifactMode, ArtifactViewVariant } from "./models";

interface ArtifactViewProps {
  id: string;
  variant: ArtifactViewVariant;
  /** For the panel: closes it. */
  onClose?: () => void;
}

export function ArtifactView({ id, variant, onClose }: ArtifactViewProps) {
  const artifact = useArtifact(id);
  const [mode, setMode] = useState<ArtifactMode>("viewing");

  if (artifact.isPending) {
    return (
      <div className="flex-1 p-6">
        <Skeleton className="h-32 w-full" aria-label="Loading document" />
      </div>
    );
  }

  if (artifact.error) {
    const missing = artifact.error instanceof ApiError && artifact.error.httpStatus === 404;
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <p role="alert">{missing ? "This document was not found." : artifact.error.message}</p>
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
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <article className={cn(variant === "page" ? "mx-auto w-full max-w-3xl py-10" : "")}>
          {variant === "page" ? (
            <h1 className="mb-6 px-6 text-3xl font-semibold">{artifact.data.title}</h1>
          ) : null}
          {mode === "editing" ? (
            <ArtifactEditing artifact={artifact.data} />
          ) : (
            <div className="px-6 py-2">
              <Markdown>{artifact.data.contentText}</Markdown>
            </div>
          )}
        </article>
      </div>
    </div>
  );
}
