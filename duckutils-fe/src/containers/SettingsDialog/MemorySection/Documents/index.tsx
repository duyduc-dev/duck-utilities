import { ArrowLeftIcon } from "@phosphor-icons/react";
import { useHashRoute } from "@/hashRoutes/useHashRoute";
import { useT } from "@/i18n";
import { DocumentList } from "./DocumentList";
import { DocumentView } from "./DocumentView";
import { EditInput } from "./EditInput";

/** "Duck's memory", in place of the section: the documents, one of them, and a way to say what to change. */
export function Documents({ documentId }: { documentId: string | undefined }) {
  const { t } = useT();
  const { select } = useHashRoute();

  return (
    <section
      aria-label={t("settings:memory.documents")}
      className="flex min-h-0 min-w-0 flex-1 flex-col"
    >
      <nav className="flex shrink-0 flex-wrap items-center gap-2 border-b px-5 py-3">
        <button
          type="button"
          className="flex items-center gap-1.5 rounded-md outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => void select("settings", "memory")}
        >
          <ArrowLeftIcon aria-hidden className="size-3.5" />
          {t("settings:sections.memory")}
        </button>
        <span aria-hidden className="text-muted-foreground">
          /
        </span>
        {documentId ? (
          <button
            type="button"
            className="rounded-md outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => void select("settings", "memory", "documents")}
          >
            {t("settings:memory.documents")}
          </button>
        ) : (
          <span aria-current="page">{t("settings:memory.documents")}</span>
        )}
      </nav>
      <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto px-5">
        {documentId ? <DocumentView key={documentId} id={documentId} /> : <DocumentList />}
      </div>
      <EditInput />
    </section>
  );
}
