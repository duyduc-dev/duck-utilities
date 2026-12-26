import { createFileRoute } from "@tanstack/react-router";
import { AuditLogsPage } from "@/app/Admin/AuditLogs";

export const Route = createFileRoute("/_main/admin/audit-logs")({
  validateSearch: ({ entityId }: Record<string, unknown>): { entityId?: string } =>
    typeof entityId === "string" && entityId ? { entityId } : {},
  component: AuditLogsRoute,
});

function AuditLogsRoute() {
  const { entityId } = Route.useSearch();
  const navigate = Route.useNavigate();

  return <AuditLogsPage entityId={entityId} onClearEntity={() => void navigate({ search: {} })} />;
}
