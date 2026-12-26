import { FileTextIcon, QuotesIcon } from "@phosphor-icons/react";
import { useT } from "@/i18n";
import type { AskAiSelection } from "@/utilities/askAi";
import { ContextChip } from "./ContextChip";

interface ContextChipsProps {
  /** The document open beside the chat, which the message is about. */
  focus: { id: string; title: string } | null;
  /** A passage chosen in it with "Ask AI". */
  selection: AskAiSelection | null;
  onDropFocus: () => void;
  onDropSelection: () => void;
}

/** What the message is about, each part taken off with its own button. */
export function ContextChips({
  focus,
  selection,
  onDropFocus,
  onDropSelection,
}: ContextChipsProps) {
  const { t } = useT();

  return (
    <>
      {focus ? (
        <ContextChip
          icon={<FileTextIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />}
          removeLabel={t("chat:composer.doNotEdit", { title: focus.title })}
          onRemove={onDropFocus}
        >
          <span className="truncate">
            {t("chat:composer.editing")} <span className="font-medium">{focus.title}</span>
          </span>
        </ContextChip>
      ) : null}
      {selection ? (
        <ContextChip
          icon={<QuotesIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />}
          removeLabel={t("chat:composer.removePassage")}
          onRemove={onDropSelection}
        >
          <span className="truncate italic">{selection.text.replace(/\s+/g, " ")}</span>
        </ContextChip>
      ) : null}
    </>
  );
}
