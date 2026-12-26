import type { DeletedDocument } from "@/api/memory/models";
import { Button } from "@duckutils/ui-kit/components/Button";
import { ModalId } from "@/containers/ModalRoot/models";
import { selectOpenModal } from "@/containers/ModalRoot/selectors";
import { useModalStore } from "@/hooks/useModalStore";
import { useT } from "@/i18n";
import { usePurgeDeleted } from "@/queries/memory/purge-deleted";
import { useRestoreDeleted } from "@/queries/memory/restore-deleted";
import { memoryError } from "@/utilities/memory";
import { messageText } from "@/utilities/message";
import { updatedOn } from "@/containers/SettingsDialog/SettingsBody/Documents/service";

export function DeletedRow({ document }: { document: DeletedDocument }) {
  const { t, language } = useT();
  const openModal = useModalStore(selectOpenModal);
  const restore = useRestoreDeleted();
  const { mutateAsync: purge } = usePurgeDeleted();
  const { id, title, category, deletedAt } = document;

  function handlePurge() {
    openModal(ModalId.CONFIRM, {
      title: t("settings:memory.purgeTitle", { title }),
      description: t("settings:memory.deleteBody"),
      confirmLabel: t("settings:memory.purge"),
      destructive: true,
      onConfirm: () => purge(id),
    });
  }

  return (
    <li className="px-2 py-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="min-w-0 flex-1 truncate">{title}</span>
        <span className="text-muted-foreground">
          {t(`settings:memory.category.${category}`)} ·{" "}
          {t("settings:memory.deletedOn", { date: updatedOn(deletedAt, language) })}
        </span>
        <span className="flex gap-1">
          <Button
            variant="outline"
            size="sm"
            disabled={restore.isPending}
            onClick={() => restore.mutate(id)}
          >
            {t("settings:memory.restore")}
          </Button>
          <Button variant="ghost" size="sm" onClick={handlePurge}>
            {t("settings:memory.purge")}
          </Button>
        </span>
      </div>
      {restore.isError ? (
        <p role="alert" className="text-destructive">
          {messageText(memoryError(restore.error), t)}
        </p>
      ) : null}
    </li>
  );
}
