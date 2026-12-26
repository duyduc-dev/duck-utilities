import { DuckWalker } from "@duckutils/ui-kit/components/DuckWalker";
import { useT } from "@/i18n";

interface WritingIndicatorProps {
  /** A step is running: the duck is on it. */
  toolRunning: boolean;
}

/** At the end of a reply's text while it is being written. */
export function WritingIndicator({ toolRunning }: WritingIndicatorProps) {
  const { t } = useT();

  return (
    <span aria-label={t("chat:messages.writing")} className="flex h-3.5 items-center">
      {toolRunning ? (
        // the duck is on the running step above: only the place of the text is marked here
        <span className="h-full w-1.5 animate-pulse bg-foreground" />
      ) : (
        <DuckWalker walking className="my-0" />
      )}
    </span>
  );
}
