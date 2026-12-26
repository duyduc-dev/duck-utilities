import type { AdminUser } from "@/api/admin/models";
import { useT } from "@/i18n";
import { UserRow } from "./UserRow";

interface UsersTableProps {
  users: AdminUser[];
  onSignInAs: (user: AdminUser) => void;
}

export function UsersTable({ users, onSignInAs }: UsersTableProps) {
  const { t } = useT();

  return (
    <div className="overflow-x-auto rounded-xl border">
      <table className="w-full text-left">
        <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2 font-medium">{t("admin:users.user")}</th>
            <th className="px-3 py-2 font-medium">{t("admin:users.roles")}</th>
            <th className="px-3 py-2 font-medium">{t("admin:users.status")}</th>
            <th className="px-3 py-2 font-medium">{t("admin:users.lastLogin")}</th>
            <th className="px-3 py-2" />
          </tr>
        </thead>
        <tbody>
          {users.map((user) => (
            <UserRow key={user.id} user={user} onSignInAs={onSignInAs} />
          ))}
        </tbody>
      </table>
      {users.length === 0 ? (
        <p className="p-6 text-center text-muted-foreground">{t("admin:users.none")}</p>
      ) : null}
    </div>
  );
}
