import { Button } from "@duckutils/ui-kit/components/Button";
import { useT } from "@/i18n";

interface ChatDeleteConfirmProps {
  /** The chat's title as shown. */
  name: string;
  pending: boolean;
  onDelete: () => void;
  onCancel: () => void;
}

export function ChatDeleteConfirm({ name, pending, onDelete, onCancel }: ChatDeleteConfirmProps) {
  const { t } = useT();

  return (
    <div
      role="alertdialog"
      aria-label={t("chat:list.deleteNamed", { title: name })}
      className="flex items-center gap-1 px-2 py-1"
    >
      <span className="min-w-0 flex-1 truncate">{t("chat:list.confirmDelete")}</span>
      <Button variant="destructive" size="xs" disabled={pending} onClick={onDelete}>
        {t("common:actions.delete")}
      </Button>
      <Button variant="outline" size="xs" onClick={onCancel}>
        {t("common:actions.cancel")}
      </Button>
    </div>
  );
}
