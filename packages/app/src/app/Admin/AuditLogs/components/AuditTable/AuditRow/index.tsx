import type { AuditLog } from "@/api/admin/models";
import { useT } from "@/i18n";
import { actionLabel, dateTime } from "@/app/Admin/service";
import { EntityLink } from "./EntityLink";

interface AuditRowProps {
  log: AuditLog;
}

export function AuditRow({ log }: AuditRowProps) {
  const { t, language } = useT();

  return (
    <tr className="border-b align-top last:border-0">
      <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">
        {dateTime(log.createdAt, t, language)}
      </td>
      <td className="px-3 py-2">{log.actorEmail ?? t("admin:audit.deletedUser")}</td>
      <td className="px-3 py-2">{actionLabel(log.action, t)}</td>
      <td className="px-3 py-2">
        <EntityLink log={log} />
      </td>
      <td className="max-w-80 px-3 py-2 font-mono text-xs break-words">
        {log.oldValues ? <div>{JSON.stringify(log.oldValues)} →</div> : null}
        {log.newValues ? <div>{JSON.stringify(log.newValues)}</div> : null}
      </td>
      <td className="px-3 py-2 text-muted-foreground">{log.ipAddress ?? ""}</td>
    </tr>
  );
}
