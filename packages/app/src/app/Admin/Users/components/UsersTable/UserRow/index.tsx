import { Link } from "@tanstack/react-router";
import type { AdminUser } from "@/api/admin/models";
import { Button } from "@duckutils/ui-kit/components/Button";
import { useT } from "@/i18n";
import { OnlineBadge } from "@/app/Admin/components/OnlineBadge";
import { UserCell } from "@/app/Admin/components/UserCell";
import { ADMIN_ROLE } from "@/app/Admin/constants";
import { dateTime, roleLabel } from "@/app/Admin/service";

interface UserRowProps {
  user: AdminUser;
  onSignInAs: (user: AdminUser) => void;
}

export function UserRow({ user, onSignInAs }: UserRowProps) {
  const { t, language } = useT();

  function handleSignInAs() {
    onSignInAs(user);
  }

  return (
    <tr className="border-b last:border-0">
      <td className="max-w-72 min-w-56 px-3 py-2">
        <Link
          to="/admin/users/$id"
          params={{ id: user.id }}
          className="block rounded-lg outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        >
          <UserCell user={user} />
        </Link>
      </td>
      <td className="px-3 py-2">{user.roles.map((item) => roleLabel(item, t)).join(", ")}</td>
      <td className="px-3 py-2">
        <div className="flex flex-wrap items-center gap-x-3">
          <span className={user.active ? "" : "text-destructive"}>
            {user.active ? t("admin:users.active") : t("admin:users.deactivated")}
          </span>
          {user.online ? <OnlineBadge /> : null}
        </div>
      </td>
      <td className="px-3 py-2 text-muted-foreground">{dateTime(user.lastLoginAt, t, language)}</td>
      <td className="px-3 py-2 text-right">
        {user.active && !user.roles.includes(ADMIN_ROLE) ? (
          <Button variant="outline" size="sm" onClick={handleSignInAs}>
            {t("admin:users.signInAs")}
          </Button>
        ) : null}
      </td>
    </tr>
  );
}
