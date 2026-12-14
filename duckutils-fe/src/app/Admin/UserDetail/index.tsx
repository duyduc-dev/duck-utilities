import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { impersonate } from "@/api/admin";
import { Button } from "@/components/Button";
import { ModalId } from "@/containers/ModalRoot/models";
import { selectOpenModal } from "@/containers/ModalRoot/selectors";
import { useModalStore } from "@/containers/ModalRoot/useModalStore";
import { Skeleton } from "@/components/Skeleton";
import { useAdminUser, useAdminUserChats } from "@/queries/admin/user";
import { useSetUserActive } from "@/queries/admin/set-active";
import { useSetUserRoles } from "@/queries/admin/set-roles";
import { useCurrentUser } from "@/queries/auth/authUser";
import { OnlineBadge } from "@/app/Admin/components/OnlineBadge";
import { UserCell } from "@/app/Admin/components/UserCell";
import { ADMIN_ROLE } from "@/app/Admin/constants";
import { dateTime, fullName, roleLabel } from "@/app/Admin/service";
import { chatTitle, relativeTime } from "@/utilities/chat";
import { useT } from "@/i18n";
import { messageText } from "@/utilities/message";

export function UserDetailPage({ id }: { id: string }) {
  const { t, language } = useT();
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
            <h1 className="text-2xl font-bold tracking-tight">{fullName(user)}</h1>
            {user.online ? <OnlineBadge /> : null}
          </div>
          <UserCell user={user} />
        </div>
        {isMe ? (
          <p className="text-muted-foreground">{t("admin:user.ownAccount")}</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={setActive.isPending} onClick={handleToggleActive}>
              {user.active ? t("admin:user.deactivate") : t("admin:user.activate")}
            </Button>
            <Button variant="outline" disabled={setRoles.isPending} onClick={handleToggleAdmin}>
              {isAdmin ? t("admin:user.removeAdmin") : t("admin:user.makeAdmin")}
            </Button>
            {user.active && !isAdmin ? (
              <Button onClick={handleSignInAs}>{t("admin:user.signInAsThis")}</Button>
            ) : null}
          </div>
        )}
      </div>

      {mutationError ? (
        <p role="alert" className="text-destructive">
          {messageText(mutationError.message, t)}
        </p>
      ) : null}

      <dl className="grid max-w-2xl grid-cols-[auto_1fr] gap-x-6 gap-y-2">
        <dt className="text-muted-foreground">{t("admin:users.status")}</dt>
        <dd className={user.active ? "" : "text-destructive"}>
          {user.active ? t("admin:users.active") : t("admin:users.deactivated")}
        </dd>
        <dt className="text-muted-foreground">{t("admin:users.roles")}</dt>
        <dd>{user.roles.map((role) => roleLabel(role, t)).join(", ")}</dd>
        <dt className="text-muted-foreground">{t("admin:user.signIn")}</dt>
        <dd>{user.googleLinked ? "Google" : t("admin:user.password")}</dd>
        <dt className="text-muted-foreground">{t("admin:user.joined")}</dt>
        <dd>{dateTime(user.createdAt, t, language)}</dd>
        <dt className="text-muted-foreground">{t("admin:users.lastLogin")}</dt>
        <dd>{dateTime(user.lastLoginAt, t, language)}</dd>
        <dt className="text-muted-foreground">{t("admin:user.chats")}</dt>
        <dd>{activity.conversations.toLocaleString(language)}</dd>
        <dt className="text-muted-foreground">{t("admin:user.translations")}</dt>
        <dd>{activity.pdfTranslations.toLocaleString(language)}</dd>
        <dt className="text-muted-foreground">{t("jobs:conversion.title")}</dt>
        <dd>{activity.pdfToWordJobs.toLocaleString(language)}</dd>
      </dl>

      <section aria-label={t("admin:user.chats")} className="flex max-w-2xl flex-col gap-2">
        <h2 className="text-title font-semibold">{t("admin:user.chats")}</h2>
        {showChats ? null : (
          <div className="flex flex-col items-start gap-2">
            <p className="text-muted-foreground">{t("admin:user.chatsNote")}</p>
            <Button variant="outline" onClick={() => setShowChats(true)}>
              {t("admin:user.showChats")}
            </Button>
          </div>
        )}
        {chats.isPending && showChats ? (
          <Skeleton className="h-16" aria-label={t("chat:list.loading")} />
        ) : null}
        {chats.error ? (
          <p role="alert" className="text-destructive">
            {t("admin:user.chatsFailed")} {messageText(chats.error.message, t)}
          </p>
        ) : null}
        {chats.data?.length === 0 ? (
          <p className="text-muted-foreground">{t("admin:user.noChats")}</p>
        ) : null}
        <ul className="flex flex-col gap-1">
          {chats.data?.map((chat) => (
            <li key={chat.id}>
              <Link
                to="/admin/conversations/$id"
                params={{ id: chat.id }}
                className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 hover:bg-muted"
              >
                <span className="truncate">{chatTitle(chat.title, t)}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {relativeTime(chat.updatedAt, t, language)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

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
