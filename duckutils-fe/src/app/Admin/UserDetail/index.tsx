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
import { UserCell } from "@/app/Admin/components/UserCell";
import { ADMIN_ROLE } from "@/app/Admin/constants";
import { dateTime, fullName, roleLabel } from "@/app/Admin/service";
import { relativeTime } from "@/utilities/chat";

export function UserDetailPage({ id }: { id: string }) {
  const { data, error, isPending } = useAdminUser(id);
  const { data: me } = useCurrentUser();
  const setActive = useSetUserActive();
  const setRoles = useSetUserRoles();
  const [showChats, setShowChats] = useState(false);
  const chats = useAdminUserChats(id, showChats);
  const openModal = useModalStore(selectOpenModal);

  if (isPending) return <Skeleton className="m-6 h-48" aria-label="Loading user" />;
  if (error || !data) {
    return (
      <p role="alert" className="p-6 text-destructive">
        Could not load this user. {error?.message}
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
      title: `Deactivate ${fullName(user)}?`,
      description: "They are signed out at once and cannot sign in until you activate them again.",
      confirmLabel: "Deactivate",
      destructive: true,
      onConfirm: () => setActive.mutateAsync({ id: user.id, active: false }),
    });
  }

  function handleToggleAdmin() {
    const roles = isAdmin
      ? user.roles.filter((role) => role !== ADMIN_ROLE)
      : [...user.roles, ADMIN_ROLE];
    openModal(ModalId.CONFIRM, {
      title: isAdmin ? `Remove admin from ${fullName(user)}?` : `Make ${fullName(user)} an admin?`,
      description: isAdmin
        ? "They lose access to the admin pages."
        : "They can see every user and every chat, and change other users.",
      confirmLabel: isAdmin ? "Remove admin" : "Make admin",
      destructive: isAdmin,
      // a user always keeps the base role
      onConfirm: () =>
        setRoles.mutateAsync({ id: user.id, roles: roles.length > 0 ? roles : ["ROLE_USER"] }),
    });
  }

  function handleSignInAs() {
    openModal(ModalId.CONFIRM, {
      title: `Sign in as ${fullName(user)}?`,
      description: "Everything you do is done as this user, until you go back to your account.",
      confirmLabel: "Sign in as user",
      onConfirm: () => impersonate(user.id),
    });
  }

  return (
    <div className="flex flex-col gap-6 p-4 lg:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <Link to="/admin/users" className="text-muted-foreground hover:underline">
            ← Users
          </Link>
          <h1 className="text-2xl font-bold tracking-tight">{fullName(user)}</h1>
          <UserCell user={user} />
        </div>
        {isMe ? (
          <p className="text-muted-foreground">This is your own account.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={setActive.isPending} onClick={handleToggleActive}>
              {user.active ? "Deactivate" : "Activate"}
            </Button>
            <Button variant="outline" disabled={setRoles.isPending} onClick={handleToggleAdmin}>
              {isAdmin ? "Remove admin" : "Make admin"}
            </Button>
            {user.active && !isAdmin ? (
              <Button onClick={handleSignInAs}>Sign in as this user</Button>
            ) : null}
          </div>
        )}
      </div>

      {mutationError ? (
        <p role="alert" className="text-destructive">
          {mutationError.message}
        </p>
      ) : null}

      <dl className="grid max-w-2xl grid-cols-[auto_1fr] gap-x-6 gap-y-2">
        <dt className="text-muted-foreground">Status</dt>
        <dd className={user.active ? "" : "text-destructive"}>
          {user.active ? "Active" : "Deactivated"}
        </dd>
        <dt className="text-muted-foreground">Roles</dt>
        <dd>{user.roles.map(roleLabel).join(", ")}</dd>
        <dt className="text-muted-foreground">Sign-in</dt>
        <dd>{user.googleLinked ? "Google" : "Password"}</dd>
        <dt className="text-muted-foreground">Joined</dt>
        <dd>{dateTime(user.createdAt)}</dd>
        <dt className="text-muted-foreground">Last login</dt>
        <dd>{dateTime(user.lastLoginAt)}</dd>
        <dt className="text-muted-foreground">Chats</dt>
        <dd>{activity.conversations}</dd>
        <dt className="text-muted-foreground">PDF translations</dt>
        <dd>{activity.pdfTranslations}</dd>
        <dt className="text-muted-foreground">PDF to Word</dt>
        <dd>{activity.pdfToWordJobs}</dd>
      </dl>

      <section aria-label="Chats" className="flex max-w-2xl flex-col gap-2">
        <h2 className="text-sm font-semibold">Chats</h2>
        {showChats ? null : (
          <div className="flex flex-col items-start gap-2">
            <p className="text-muted-foreground">
              Reading a user&apos;s chats is written to the audit log.
            </p>
            <Button variant="outline" onClick={() => setShowChats(true)}>
              Show chats
            </Button>
          </div>
        )}
        {chats.isPending && showChats ? <Skeleton className="h-16" aria-label="Loading chats" /> : null}
        {chats.error ? (
          <p role="alert" className="text-destructive">
            Could not load the chats. {chats.error.message}
          </p>
        ) : null}
        {chats.data?.length === 0 ? <p className="text-muted-foreground">No chats.</p> : null}
        <ul className="flex flex-col gap-1">
          {chats.data?.map((chat) => (
            <li key={chat.id}>
              <Link
                to="/admin/conversations/$id"
                params={{ id: chat.id }}
                className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 hover:bg-muted"
              >
                <span className="truncate">{chat.title}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {relativeTime(chat.updatedAt)}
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
        See what admins did to this user →
      </Link>
    </div>
  );
}
