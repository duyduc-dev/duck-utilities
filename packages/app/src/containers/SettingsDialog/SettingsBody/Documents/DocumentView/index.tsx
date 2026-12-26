import { useState, lazy, Suspense } from "react";
import { PencilSimpleIcon, TrashIcon } from "@phosphor-icons/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import { Skeleton } from "@duckutils/ui-kit/components/Skeleton";
import { MemoryText } from "@/containers/MemoryText";
import { ModalId } from "@/containers/ModalRoot/models";
import { selectOpenModal } from "@/containers/ModalRoot/selectors";
import { useModalStore } from "@/hooks/useModalStore";
import { useHashRoute } from "@/hooks/useHashRoute";
import { useT } from "@/i18n";
import { useDocument } from "@/queries/memory/document";
import { useRemoveDocument } from "@/queries/memory/remove-document";
import { LoadError } from "@/containers/SettingsDialog/SettingsBody/MemorySection/LoadError";
import { updatedOn } from "../service";
import { History } from "./History";

const DocumentForm = lazy(() =>
  import("./DocumentForm").then((module) => ({ default: module.DocumentForm })),
);

export function DocumentView({ id }: { id: string }) {
  const { t, language } = useT();
  const { select } = useHashRoute();
  const openModal = useModalStore(selectOpenModal);
  const document = useDocument(id);
  const { mutateAsync: remove } = useRemoveDocument();
  const [editing, setEditing] = useState(false);

  if (document.isPending) {
    return <Skeleton className="my-4 h-40 w-full" aria-label={t("settings:loading")} />;
  }
  if (!document.data) {
    return <LoadError error={document.error} onRetry={() => void document.refetch()} />;
  }
  const { title, description, content, updatedAt } = document.data;

  if (editing) {
    return (
      <Suspense
        fallback={<Skeleton className="my-4 h-40 w-full" aria-label={t("settings:loading")} />}
      >
        <DocumentForm document={document.data} onDone={() => setEditing(false)} />
      </Suspense>
    );
  }

  function handleDelete() {
    openModal(ModalId.CONFIRM, {
      title: t("settings:memory.deleteTitle", { title }),
      description: t("settings:memory.deleteBody"),
      confirmLabel: t("common:actions.delete"),
      destructive: true,
      onConfirm: async () => {
        await remove(id);
        await select("settings", "memory", "documents");
      },
    });
  }

  return (
    <article className="py-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-title font-semibold wrap-anywhere">{title}</h3>
          <p className="text-muted-foreground">{description}</p>
          <p className="text-muted-foreground">
            {t("settings:memory.updated", { date: updatedOn(updatedAt, language) })}
          </p>
        </div>
        <div className="flex gap-1">
          <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
            <PencilSimpleIcon aria-hidden />
            {t("common:actions.edit")}
          </Button>
          <Button variant="destructive" size="sm" onClick={handleDelete}>
            <TrashIcon aria-hidden />
            {t("common:actions.delete")}
          </Button>
        </div>
      </div>
      <MemoryText className="mt-4">{content}</MemoryText>
      <History documentId={id} />
    </article>
  );
}
