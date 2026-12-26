import { FileTextIcon } from "@phosphor-icons/react";
import type { ArtifactSummary } from "@/api/artifacts/models";
import { relativeTime } from "@/utilities/chat";
import { useT } from "@/i18n";

interface ArtifactOptionProps {
  artifact: ArtifactSummary;
  onPick: (id: string) => void;
}

export function ArtifactOption({ artifact, onPick }: ArtifactOptionProps) {
  const { t, language } = useT();
  return (
    <li>
      <button
        type="button"
        onClick={() => onPick(artifact.id)}
        className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left outline-none hover:bg-muted focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
      >
        <FileTextIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate">{artifact.title}</span>
        <span className="shrink-0 text-[11px] text-muted-foreground">
          {relativeTime(artifact.lastOpenedAt ?? artifact.updatedAt, t, language)}
        </span>
      </button>
    </li>
  );
}
