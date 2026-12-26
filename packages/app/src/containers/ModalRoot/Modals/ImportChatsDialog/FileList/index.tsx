import { useT } from "@/i18n";
import { cn } from "@duckutils/ui-kit/lib/utils";
import { messageText } from "@/utilities/message";
import type { FileResult, Unused } from "../models";

interface FileListProps {
  results: FileResult[];
  unused?: Unused[];
}

/** How each file does. */
export function FileList({ results, unused = [] }: FileListProps) {
  const { t } = useT();
  if (!results.length && !unused.length) return null;

  return (
    <ul
      aria-label={t("chat:import.files.results")}
      className="max-h-[30dvh] shrink-0 space-y-1 overflow-y-auto rounded-lg border p-2"
    >
      {results.map((result) => (
        <li key={result.key}>
          <span className="block font-medium break-all">{result.name}</span>
          <span
            className={cn(
              result.status === "failed" ? "text-destructive" : "text-muted-foreground",
            )}
          >
            {t(`chat:import.files.status.${result.status}`)}
            {result.reason ? ` · ${messageText(result.reason, t)}` : null}
            {result.chatTitle ? ` · ${result.chatTitle}` : null}
          </span>
        </li>
      ))}
      {unused.map(({ name, reason }) => (
        <li key={`${name}/${JSON.stringify(reason)}`}>
          <span className="block font-medium break-all">{name}</span>
          <span className="text-muted-foreground">{messageText(reason, t)}</span>
        </li>
      ))}
    </ul>
  );
}
