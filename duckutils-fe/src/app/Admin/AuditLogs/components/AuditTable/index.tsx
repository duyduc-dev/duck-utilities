import type { AuditLog } from "@/api/admin/models";
import { useT } from "@/i18n";
import { AuditRow } from "./AuditRow";

interface AuditTableProps {
  logs: AuditLog[];
}

export function AuditTable({ logs }: AuditTableProps) {
  const { t } = useT();

  return (
    <div className="overflow-x-auto rounded-xl border">
      <table className="w-full text-left">
        <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2 font-medium">{t("admin:audit.when")}</th>
            <th className="px-3 py-2 font-medium">{t("admin:audit.admin")}</th>
            <th className="px-3 py-2 font-medium">{t("admin:audit.action")}</th>
            <th className="px-3 py-2 font-medium">{t("admin:audit.on")}</th>
            <th className="px-3 py-2 font-medium">{t("admin:audit.change")}</th>
            <th className="px-3 py-2 font-medium">{t("admin:audit.from")}</th>
          </tr>
        </thead>
        <tbody>
          {logs.map((log) => (
            <AuditRow key={log.id} log={log} />
          ))}
        </tbody>
      </table>
      {logs.length === 0 ? (
        <p className="p-6 text-center text-muted-foreground">{t("admin:audit.empty")}</p>
      ) : null}
    </div>
  );
}
