import { FileTextIcon } from "@phosphor-icons/react";
import type { ArtifactSummary } from "@/api/artifacts/models";
import { cn } from "@duckutils/ui-kit/lib/utils";
import { useT } from "@/i18n";

interface MentionListProps {
  items: ArtifactSummary[];
  /** The option the keyboard is on. */
  activeIndex: number;
  loading: boolean;
  onPick: (artifact: ArtifactSummary) => void;
}

/** The documents offered after an "@" in the message box, above it. */
export function MentionList({ items, activeIndex, loading, onPick }: MentionListProps) {
  const { t } = useT();
  return (
    <ul
      role="listbox"
      aria-label={t("chat:header.documents")}
      className="absolute bottom-full left-0 z-10 mb-1 max-h-56 w-72 max-w-full overflow-y-auto rounded-lg bg-popover p-1 text-sm shadow-md ring-1 ring-foreground/10"
    >
      {items.length === 0 ? (
        <li className="px-2 py-1.5 text-muted-foreground">
          {loading ? t("chat:mention.searching") : t("chat:mention.none")}
        </li>
      ) : (
        items.map((item, index) => (
          <li key={item.id} role="option" aria-selected={index === activeIndex}>
            <button
              type="button"
              // the box keeps the focus, so the caret stays where it was
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onPick(item)}
              className={cn(
                "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left outline-none",
                index === activeIndex ? "bg-muted" : "hover:bg-muted",
              )}
            >
              <FileTextIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              <span className="truncate">{item.title}</span>
            </button>
          </li>
        ))
      )}
    </ul>
  );
}
