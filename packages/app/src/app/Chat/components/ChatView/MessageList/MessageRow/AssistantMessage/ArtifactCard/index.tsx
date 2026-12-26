import { FileTextIcon } from "@phosphor-icons/react";
import type { ArtifactRef } from "@/api/artifacts/models";
import { useT } from "@/i18n";

interface ArtifactCardProps {
  artifact: ArtifactRef;
  /** Whether it is the document open in the side panel. */
  active: boolean;
  onOpen: (id: string) => void;
}

export function ArtifactCard({ artifact, active, onOpen }: ArtifactCardProps) {
  const { t } = useT();
  const action =
    artifact.action === "created"
      ? t("chat:document_card.created")
      : t("chat:document_card.updated");

  function handleOpen() {
    onOpen(artifact.id);
  }

  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={t("chat:document_card.open", { title: artifact.title })}
      onClick={handleOpen}
      className="flex w-fit max-w-full items-center gap-3 rounded-xl border bg-muted/40 px-3 py-2 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-ring"
    >
      <FileTextIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-medium">{artifact.title}</span>
        <span className="text-xs text-muted-foreground">{action}</span>
      </span>
    </button>
  );
}
