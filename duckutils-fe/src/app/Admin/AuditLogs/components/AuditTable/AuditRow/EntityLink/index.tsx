import { Link } from "@tanstack/react-router";
import type { AuditLog } from "@/api/admin/models";
import { useT } from "@/i18n";

interface EntityLinkProps {
  log: AuditLog;
}

/** What the action was done to, as a link where there is a page for it. */
export function EntityLink({ log }: EntityLinkProps) {
  const { t } = useT();
  const { entityType, entityId } = log;

  if (entityType === "user" && entityId) {
    return (
      <Link to="/admin/users/$id" params={{ id: entityId }} className="hover:underline">
        {t("admin:audit.userEntity", { id: entityId.slice(0, 8) })}
      </Link>
    );
  }
  if (entityType === "conversation" && entityId) {
    return (
      <Link to="/admin/conversations/$id" params={{ id: entityId }} className="hover:underline">
        {t("admin:audit.chatEntity", { id: entityId.slice(0, 8) })}
      </Link>
    );
  }
  return entityType ?? "";
}
