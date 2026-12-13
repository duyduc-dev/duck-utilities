import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Skeleton } from "@/components/Skeleton";
import { useAuditLogs } from "@/queries/admin/audit-logs";
import { Pager } from "@/app/Admin/components/Pager";
import { AUDIT_ACTIONS } from "@/app/Admin/constants";
import { actionLabel, dateTime } from "@/app/Admin/service";
import { useT } from "@/i18n";
import { messageText } from "@/utilities/message";

const SELECT =
  "h-8 rounded-lg border border-input bg-transparent px-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50 dark:bg-input/30";

interface AuditLogsPageProps {
  /** Only what happened to this user (or chat); from the address. */
  entityId: string | undefined;
  onClearEntity: () => void;
}

export function AuditLogsPage({ entityId, onClearEntity }: AuditLogsPageProps) {
  const { t, language } = useT();
  const [action, setAction] = useState("");
  const [page, setPage] = useState(0);
  const { data, error, isPending } = useAuditLogs({ action, entityId: entityId ?? "", page });

  return (
    <div className="flex min-w-0 flex-col gap-4 p-4 lg:p-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">{t("admin:audit.title")}</h1>
        <p className="text-muted-foreground">{t("admin:audit.hint")}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label={t("admin:audit.action")}
          className={SELECT}
          value={action}
          onChange={(event) => {
            setAction(event.target.value);
            setPage(0);
          }}
        >
          <option value="">{t("admin:audit.anyAction")}</option>
          {AUDIT_ACTIONS.map((value) => (
            <option key={value} value={value}>
              {actionLabel(value, t)}
            </option>
          ))}
        </select>
        {entityId ? (
          <button
            type="button"
            onClick={onClearEntity}
            className="h-8 rounded-lg border px-2 text-xs hover:bg-muted"
          >
            {t("admin:audit.clearEntity")}
          </button>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="text-destructive">
          {t("admin:audit.failed")} {messageText(error.message, t)}
        </p>
      ) : null}

      {isPending ? (
        <Skeleton className="h-48 w-full" aria-label={t("admin:audit.loading")} />
      ) : data ? (
        <>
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
                {data.content.map((log) => (
                  <tr key={log.id} className="border-b align-top last:border-0">
                    <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">
                      {dateTime(log.createdAt, t, language)}
                    </td>
                    <td className="px-3 py-2">{log.actorEmail ?? t("admin:audit.deletedUser")}</td>
                    <td className="px-3 py-2">{actionLabel(log.action, t)}</td>
                    <td className="px-3 py-2">
                      {log.entityType === "user" && log.entityId ? (
                        <Link
                          to="/admin/users/$id"
                          params={{ id: log.entityId }}
                          className="hover:underline"
                        >
                          {t("admin:audit.userEntity", { id: log.entityId.slice(0, 8) })}
                        </Link>
                      ) : log.entityType === "conversation" && log.entityId ? (
                        <Link
                          to="/admin/conversations/$id"
                          params={{ id: log.entityId }}
                          className="hover:underline"
                        >
                          {t("admin:audit.chatEntity", { id: log.entityId.slice(0, 8) })}
                        </Link>
                      ) : (
                        (log.entityType ?? "")
                      )}
                    </td>
                    <td className="max-w-80 px-3 py-2 font-mono text-xs break-words">
                      {log.oldValues ? <div>{JSON.stringify(log.oldValues)} →</div> : null}
                      {log.newValues ? <div>{JSON.stringify(log.newValues)}</div> : null}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">{log.ipAddress ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.content.length === 0 ? (
              <p className="p-6 text-center text-muted-foreground">{t("admin:audit.empty")}</p>
            ) : null}
          </div>
          <Pager page={data} onPage={setPage} />
        </>
      ) : null}
    </div>
  );
}
