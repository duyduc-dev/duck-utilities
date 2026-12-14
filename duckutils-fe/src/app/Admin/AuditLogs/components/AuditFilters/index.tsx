import { OptionSelect } from "@/containers/OptionSelect";
import { useT } from "@/i18n";
import { AUDIT_ACTIONS } from "@/app/Admin/constants";
import { actionLabel } from "@/app/Admin/service";

interface AuditFiltersProps {
  action: string;
  /** Narrowed to one user or chat, which can be lifted. */
  narrowed: boolean;
  onAction: (action: string) => void;
  onClearEntity: () => void;
}

export function AuditFilters({ action, narrowed, onAction, onClearEntity }: AuditFiltersProps) {
  const { t } = useT();

  return (
    <div className="flex flex-wrap items-center gap-2">
      <OptionSelect
        label={t("admin:audit.action")}
        value={action}
        options={[
          { value: "", label: t("admin:audit.anyAction") },
          ...AUDIT_ACTIONS.map((value) => ({ value, label: actionLabel(value, t) })),
        ]}
        onChange={onAction}
        className="min-w-48"
      />
      {narrowed ? (
        <button
          type="button"
          onClick={onClearEntity}
          className="h-8 rounded-lg border px-2 text-xs hover:bg-muted"
        >
          {t("admin:audit.clearEntity")}
        </button>
      ) : null}
    </div>
  );
}
