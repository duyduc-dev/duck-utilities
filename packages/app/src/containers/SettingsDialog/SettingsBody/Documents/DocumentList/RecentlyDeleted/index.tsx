import type { DeletedDocument } from "@/api/memory/models";
import { useT } from "@/i18n";
import { useDeletedDocuments } from "@/queries/memory/deleted";
import { LoadError } from "@/containers/SettingsDialog/SettingsBody/MemorySection/LoadError";
import { DeletedRow } from "./DeletedRow";

export function RecentlyDeleted() {
  const { t } = useT();
  const deleted = useDeletedDocuments();

  if (deleted.isError && !deleted.data) {
    return <LoadError error={deleted.error} onRetry={() => void deleted.refetch()} />;
  }
  if (!deleted.data?.length) return null;

  return (
    <div>
      <h3 className="border-b px-2 pt-4 pb-2 font-semibold">{t("settings:memory.deleted")}</h3>
      <p className="px-2 pt-2 text-muted-foreground">{t("settings:memory.deletedHint")}</p>
      <ul className="divide-y">
        {deleted.data.map((document: DeletedDocument) => (
          <DeletedRow key={document.id} document={document} />
        ))}
      </ul>
    </div>
  );
}
