import type { KeyboardEvent } from "react";
import type { Artifact } from "@/api/artifacts/models";
import { cn } from "@duckutils/ui-kit/lib/utils";
import { useUpdateArtifact } from "@/queries/artifacts/update";
import { useT } from "@/i18n";

const MAX_TITLE_LENGTH = 255;

/** The title as a text box that looks like a heading: Enter or leaving it saves, Escape goes back. */
export function ArtifactTitle({
  artifact,
  className,
}: {
  artifact: Artifact;
  /** Extra classes; they win over the defaults, so the same box can be a bigger heading. */
  className?: string;
}) {
  const { t } = useT();
  const update = useUpdateArtifact();

  function handleBlur(input: HTMLInputElement) {
    const title = input.value.trim();

    // a document always has a title
    if (!title || title === artifact.title) {
      input.value = artifact.title;
      return;
    }
    update.mutate({ id: artifact.id, title }, { onError: () => (input.value = artifact.title) });
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    if (event.key === "Escape") input.value = artifact.title;
    if (event.key === "Escape" || event.key === "Enter") input.blur();
  }

  return (
    <input
      // a title changed from outside (the assistant, another tab) replaces what is shown
      key={artifact.title}
      type="text"
      aria-label={t("artifacts:title")}
      defaultValue={artifact.title}
      maxLength={MAX_TITLE_LENGTH}
      onBlur={(event) => handleBlur(event.currentTarget)}
      onKeyDown={handleKeyDown}
      className={cn(
        "min-w-0 flex-1 truncate rounded-md bg-transparent px-1.5 py-1 text-xs font-medium outline-none hover:bg-muted focus-visible:bg-muted focus-visible:ring-1 focus-visible:ring-ring",
        className,
      )}
    />
  );
}
