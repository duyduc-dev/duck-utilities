import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Skeleton } from "@/components/Skeleton";
import { useAuditLogs } from "@/queries/admin/audit-logs";
import { Pager } from "@/app/Admin/components/Pager";
import { AUDIT_ACTIONS } from "@/app/Admin/constants";
import { dateTime } from "@/app/Admin/service";

const SELECT =
  "h-8 rounded-lg border border-input bg-transparent px-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50 dark:bg-input/30";

interface AuditLogsPageProps {
  /** Only what happened to this user (or chat); from the address. */
  entityId: string | undefined;
  onClearEntity: () => void;
}

export function AuditLogsPage({ entityId, onClearEntity }: AuditLogsPageProps) {
  const [action, setAction] = useState("");
  const [page, setPage] = useState(0);
  const { data, error, isPending } = useAuditLogs({ action, entityId: entityId ?? "", page });

  return (
    <div className="flex min-w-0 flex-col gap-4 p-4 lg:p-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Audit log</h1>
        <p className="text-muted-foreground">What admins did, newest first</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Action"
          className={SELECT}
          value={action}
          onChange={(event) => {
            setAction(event.target.value);
            setPage(0);
          }}
        >
          <option value="">Any action</option>
          {Object.entries(AUDIT_ACTIONS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {entityId ? (
          <button
            type="button"
            onClick={onClearEntity}
            className="h-8 rounded-lg border px-2 text-xs hover:bg-muted"
          >
            Only one user or chat · Clear
          </button>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="text-destructive">
          Could not load the audit log. {error.message}
        </p>
      ) : null}

      {isPending ? (
        <Skeleton className="h-48 w-full" aria-label="Loading audit log" />
      ) : data ? (
        <>
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full text-left">
              <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">When</th>
                  <th className="px-3 py-2 font-medium">Admin</th>
                  <th className="px-3 py-2 font-medium">Action</th>
                  <th className="px-3 py-2 font-medium">On</th>
                  <th className="px-3 py-2 font-medium">Change</th>
                  <th className="px-3 py-2 font-medium">From</th>
                </tr>
              </thead>
              <tbody>
                {data.content.map((log) => (
                  <tr key={log.id} className="border-b align-top last:border-0">
                    <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">
                      {dateTime(log.createdAt)}
                    </td>
                    <td className="px-3 py-2">{log.actorEmail ?? "Deleted user"}</td>
                    <td className="px-3 py-2">{AUDIT_ACTIONS[log.action] ?? log.action}</td>
                    <td className="px-3 py-2">
                      {log.entityType === "user" && log.entityId ? (
                        <Link
                          to="/admin/users/$id"
                          params={{ id: log.entityId }}
                          className="hover:underline"
                        >
                          user {log.entityId.slice(0, 8)}
                        </Link>
                      ) : log.entityType === "conversation" && log.entityId ? (
                        <Link
                          to="/admin/conversations/$id"
                          params={{ id: log.entityId }}
                          className="hover:underline"
                        >
                          chat {log.entityId.slice(0, 8)}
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
              <p className="p-6 text-center text-muted-foreground">Nothing recorded yet.</p>
            ) : null}
          </div>
          <Pager page={data} onPage={setPage} />
        </>
      ) : null}
    </div>
  );
}
