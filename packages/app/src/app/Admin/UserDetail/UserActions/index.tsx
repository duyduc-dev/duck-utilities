import { Button } from "@duckutils/ui-kit/components/Button";
import { useT } from "@/i18n";
import type { AdminUser } from "@/api/admin/models";

interface UserActionsProps {
  user: AdminUser;
  isMe: boolean;
  isAdmin: boolean;
  isActivePending: boolean;
  isRolesPending: boolean;
  onToggleActive: () => void;
  onToggleAdmin: () => void;
  onSignInAs: () => void;
}

/** What an admin can do to this account; a note instead when it is their own. */
export function UserActions({
  user,
  isMe,
  isAdmin,
  isActivePending,
  isRolesPending,
  onToggleActive,
  onToggleAdmin,
  onSignInAs,
}: UserActionsProps) {
  const { t } = useT();

  if (isMe) return <p className="text-muted-foreground">{t("admin:user.ownAccount")}</p>;

  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" disabled={isActivePending} onClick={onToggleActive}>
        {user.active ? t("admin:user.deactivate") : t("admin:user.activate")}
      </Button>
      <Button variant="outline" disabled={isRolesPending} onClick={onToggleAdmin}>
        {isAdmin ? t("admin:user.removeAdmin") : t("admin:user.makeAdmin")}
      </Button>
      {user.active && !isAdmin ? (
        <Button onClick={onSignInAs}>{t("admin:user.signInAsThis")}</Button>
      ) : null}
    </div>
  );
}
