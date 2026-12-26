import type { ArtifactSummary } from "@/api/artifacts/models";
import { Button } from "@duckutils/ui-kit/components/Button";
import { Card } from "@duckutils/ui-kit/components/Card";
import { useT } from "@/i18n";

interface DeleteConfirmProps {
  artifact: ArtifactSummary;
  isPending: boolean;
  onDelete: () => void;
  onCancel: () => void;
}

/** The card asks before the document goes, and says what else it touches. */
export function DeleteConfirm({ artifact, isPending, onDelete, onCancel }: DeleteConfirmProps) {
  const { t } = useT();

  return (
    <Card
      size="sm"
      role="alertdialog"
      aria-label={t("artifacts:deleteNamed", { title: artifact.title })}
      className="min-h-44 justify-center gap-3 px-(--card-spacing)"
    >
      <p className="font-medium">{t("artifacts:deleteTitle", { title: artifact.title })}</p>
      <p className="text-muted-foreground">
        {artifact.conversationCount > 0
          ? `${t("artifacts:deleteFromChats", { count: artifact.conversationCount })} `
          : ""}
        {t("artifacts:noUndo")}
      </p>
      <div className="flex gap-2">
        <Button variant="destructive" size="sm" disabled={isPending} onClick={onDelete}>
          {t("common:actions.delete")}
        </Button>
        <Button variant="outline" size="sm" onClick={onCancel}>
          {t("common:actions.cancel")}
        </Button>
      </div>
    </Card>
  );
}
