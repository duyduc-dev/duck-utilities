import { useState } from "react";
import { Skeleton } from "@duckutils/ui-kit/components/Skeleton";
import { useAuditLogs } from "@/queries/admin/audit-logs";
import { Pager } from "@/app/Admin/components/Pager";
import { useT } from "@/i18n";
import { AuditFilters } from "./components/AuditFilters";
import { AuditTable } from "./components/AuditTable";
import { messageText } from "@/utilities/message";

interface AuditLogsPageProps {
  /** Only what happened to this user (or chat); from the address. */
  entityId: string | undefined;
  onClearEntity: () => void;
}

export function AuditLogsPage({ entityId, onClearEntity }: AuditLogsPageProps) {
  const { t } = useT();
  const [action, setAction] = useState("");
  const [page, setPage] = useState(0);
  const { data, error, isPending } = useAuditLogs({ action, entityId: entityId ?? "", page });

  function handleActionChange(next: string) {
    setAction(next);
    setPage(0);
  }

  return (
    <div className="flex min-w-0 flex-col gap-4 p-4 lg:p-6">
      <div>
        <h1 className="text-[28px]/9 font-semibold tracking-[-0.02em]">{t("admin:audit.title")}</h1>
        <p className="text-muted-foreground">{t("admin:audit.hint")}</p>
      </div>

      <AuditFilters
        action={action}
        narrowed={!!entityId}
        onAction={handleActionChange}
        onClearEntity={onClearEntity}
      />

      {error ? (
        <p role="alert" className="text-destructive">
          {t("admin:audit.failed")} {messageText(error.message, t)}
        </p>
      ) : null}

      {isPending ? (
        <Skeleton className="h-48 w-full" aria-label={t("admin:audit.loading")} />
      ) : data ? (
        <>
          <AuditTable logs={data.content} />
          <Pager page={data} onPage={setPage} />
        </>
      ) : null}
    </div>
  );
}
