import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { impersonate } from "@/api/admin";
import { ModalId } from "@/containers/ModalRoot/models";
import { selectOpenModal } from "@/containers/ModalRoot/selectors";
import { useModalStore } from "@/hooks/useModalStore";
import { Skeleton } from "@duckutils/ui-kit/components/Skeleton";
import { useAdminUser, useAdminUserChats } from "@/queries/admin/user";
import { useSetUserActive } from "@/queries/admin/set-active";
import { useSetUserRoles } from "@/queries/admin/set-roles";
import { useCurrentUser } from "@/queries/auth/authUser";
import { OnlineBadge } from "@/app/Admin/components/OnlineBadge";
import { UserCell } from "@/app/Admin/components/UserCell";
import { ADMIN_ROLE } from "@/app/Admin/constants";
import { fullName } from "@/app/Admin/service";
import { useT } from "@/i18n";
import { messageText } from "@/utilities/message";
import { UserActions } from "./UserActions";
import { UserChats } from "./UserChats";
import { UserFacts } from "./UserFacts";

export function UserDetailPage({ id }: { id: string }) {
  const { t } = useT();
  const { data, error, isPending } = useAdminUser(id);
  const { data: me } = useCurrentUser();
  const setActive = useSetUserActive();
  const setRoles = useSetUserRoles();
  const [showChats, setShowChats] = useState(false);
  const chats = useAdminUserChats(id, showChats);
  const openModal = useModalStore(selectOpenModal);

  if (isPending) return <Skeleton className="m-6 h-48" aria-label={t("admin:user.loading")} />;
  // a refresh that fails leaves what is on screen
  if (!data) {
    return (
      <p role="alert" className="p-6 text-destructive">
        {t("admin:user.failed")} {error ? messageText(error.message, t) : null}
      </p>
    );
  }

  const { user, activity } = data;
  const isMe = me?.id === user.id;
  const isAdmin = user.roles.includes(ADMIN_ROLE);
  const mutationError = setActive.error;

  function handleToggleActive() {
    // activating is harmless; only deactivating asks
    if (!user.active) {
      setActive.mutate({ id: user.id, active: true });
      return;
    }
    openModal(ModalId.CONFIRM, {
      title: t("admin:user.deactivateTitle", { name: fullName(user) }),
      description: t("admin:user.deactivateDescription"),
      confirmLabel: t("admin:user.deactivate"),
      destructive: true,
      onConfirm: () => setActive.mutateAsync({ id: user.id, active: false }),
    });
  }

  function handleToggleAdmin() {
    const roles = isAdmin
      ? user.roles.filter((role) => role !== ADMIN_ROLE)
      : [...user.roles, ADMIN_ROLE];
    openModal(ModalId.CONFIRM, {
      title: isAdmin
        ? t("admin:user.removeAdminTitle", { name: fullName(user) })
        : t("admin:user.makeAdminTitle", { name: fullName(user) }),
      description: isAdmin
        ? t("admin:user.removeAdminDescription")
        : t("admin:user.makeAdminDescription"),
      confirmLabel: isAdmin ? t("admin:user.removeAdmin") : t("admin:user.makeAdmin"),
      destructive: isAdmin,
      // a user always keeps the base role
      onConfirm: () =>
        setRoles.mutateAsync({ id: user.id, roles: roles.length > 0 ? roles : ["ROLE_USER"] }),
    });
  }

  function handleShowChats() {
    setShowChats(true);
  }

  function handleSignInAs() {
    openModal(ModalId.CONFIRM, {
      title: t("admin:signInAs.title", { name: fullName(user) }),
      description: t("admin:signInAs.description"),
      confirmLabel: t("admin:signInAs.confirm"),
      onConfirm: () => impersonate(user.id),
    });
  }

  return (
    <div className="flex flex-col gap-6 p-4 lg:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <Link to="/admin/users" className="text-muted-foreground hover:underline">
            ← {t("admin:users.title")}
          </Link>
          <div className="flex flex-wrap items-center gap-x-3">
            <h1 className="text-2xl font-semibold tracking-tight">{fullName(user)}</h1>
            {user.online ? <OnlineBadge /> : null}
          </div>
          <UserCell user={user} />
        </div>
        <UserActions
          user={user}
          isMe={isMe}
          isAdmin={isAdmin}
          isActivePending={setActive.isPending}
          isRolesPending={setRoles.isPending}
          onToggleActive={handleToggleActive}
          onToggleAdmin={handleToggleAdmin}
          onSignInAs={handleSignInAs}
        />
      </div>

      {mutationError ? (
        <p role="alert" className="text-destructive">
          {messageText(mutationError.message, t)}
        </p>
      ) : null}

      <UserFacts user={user} activity={activity} />

      <UserChats isShown={showChats} chats={chats} onShow={handleShowChats} />

      <Link
        to="/admin/audit-logs"
        search={{ entityId: user.id }}
        className="w-fit text-muted-foreground hover:underline"
      >
        {t("admin:user.seeAudit")} →
      </Link>
    </div>
  );
}
