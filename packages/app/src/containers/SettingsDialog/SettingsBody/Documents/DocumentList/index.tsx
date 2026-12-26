import { MEMORY_CATEGORIES, type MemoryDocumentSummary } from "@/api/memory/models";
import { Skeleton } from "@duckutils/ui-kit/components/Skeleton";
import { useHashRoute } from "@/hooks/useHashRoute";
import { useT } from "@/i18n";
import { useDocuments } from "@/queries/memory/documents";
import { LoadError } from "@/containers/SettingsDialog/SettingsBody/MemorySection/LoadError";
import { updatedOn } from "../service";
import { RecentlyDeleted } from "./RecentlyDeleted";
import { Waiting } from "./Waiting";

export function DocumentList() {
  const { t, language } = useT();
  const { select } = useHashRoute();
  const documents = useDocuments();

  if (documents.isPending) {
    return <Skeleton className="my-4 h-40 w-full" aria-label={t("settings:loading")} />;
  }
  if (!documents.data) {
    return <LoadError error={documents.error} onRetry={() => void documents.refetch()} />;
  }
  const row = ({ id, title, description, updatedAt }: MemoryDocumentSummary) => (
    <li key={id}>
      <button
        type="button"
        className="grid w-full grid-cols-[minmax(0,11rem)_minmax(0,1fr)_7rem] items-center gap-4 px-2 py-3 text-left outline-none hover:bg-muted focus-visible:bg-muted max-sm:grid-cols-[minmax(0,1fr)_auto]"
        onClick={() => void select("settings", "memory", "documents", id)}
      >
        <span className="truncate">{title}</span>
        <span className="truncate text-muted-foreground max-sm:hidden">{description}</span>
        <span className="text-muted-foreground">
          {t("settings:memory.updated", { date: updatedOn(updatedAt, language) })}
        </span>
      </button>
    </li>
  );

  return (
    <div className="pb-2">
      <Waiting />
      {documents.data.length === 0 ? (
        <p className="px-2 py-4 text-muted-foreground">{t("settings:memory.empty")}</p>
      ) : null}
      {MEMORY_CATEGORIES.map((category) => {
        const items = documents.data
          .filter((document) => document.category === category)
          .sort((a, b) => a.title.localeCompare(b.title, language));
        return items.length > 0 ? (
          <div key={category}>
            <h3 className="border-b px-2 pt-4 pb-2 font-semibold">
              {t(`settings:memory.category.${category}`)}
            </h3>
            <ul className="divide-y">{items.map(row)}</ul>
          </div>
        ) : null;
      })}
      <RecentlyDeleted />
    </div>
  );
}
