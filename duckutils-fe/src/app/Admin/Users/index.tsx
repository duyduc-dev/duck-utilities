import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { impersonate } from "@/api/admin";
import type { AdminUser, UserFilter } from "@/api/admin/models";
import { Button } from "@/components/Button";
import { ModalId } from "@/containers/ModalRoot/models";
import { selectOpenModal } from "@/containers/ModalRoot/selectors";
import { useModalStore } from "@/containers/ModalRoot/useModalStore";
import { Input } from "@/components/Input";
import { Skeleton } from "@/components/Skeleton";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useAdminUsers } from "@/queries/admin/users";
import { OnlineBadge } from "@/app/Admin/components/OnlineBadge";
import { Pager } from "@/app/Admin/components/Pager";
import { UserCell } from "@/app/Admin/components/UserCell";
import { ADMIN_ROLE, ROLES } from "@/app/Admin/constants";
import { dateTime, fullName, roleLabel } from "@/app/Admin/service";
import { useT } from "@/i18n";
import { messageText } from "@/utilities/message";

const SELECT =
  "h-8 rounded-lg border border-input bg-transparent px-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50 dark:bg-input/30";

export function UsersPage() {
  const { t, language } = useT();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<UserFilter["active"]>("");
  const [role, setRole] = useState("");
  const [page, setPage] = useState(0);
  const openModal = useModalStore(selectOpenModal);
  const query = useDebouncedValue(search.trim());
  const { data, error, isPending } = useAdminUsers({ query, active: status, role, page });

  // a new filter starts at the first page
  function changeFilter(change: () => void) {
    change();
    setPage(0);
  }

  function handleSignInAs(user: AdminUser) {
    openModal(ModalId.CONFIRM, {
      title: t("admin:signInAs.title", { name: fullName(user) }),
      description: t("admin:signInAs.description"),
      confirmLabel: t("admin:signInAs.confirm"),
      onConfirm: () => impersonate(user.id),
    });
  }

  return (
    <div className="flex min-w-0 flex-col gap-4 p-4 lg:p-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">{t("admin:users.title")}</h1>
        <p className="text-muted-foreground">{t("admin:users.hint")}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative w-full max-w-sm">
          <MagnifyingGlassIcon
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label={t("admin:users.search")}
            placeholder={t("admin:users.searchHint")}
            value={search}
            onChange={(event) => changeFilter(() => setSearch(event.target.value))}
            className="pl-8"
          />
        </div>
        <select
          aria-label={t("admin:users.status")}
          className={SELECT}
          value={status}
          onChange={(event) =>
            changeFilter(() => setStatus(event.target.value as UserFilter["active"]))
          }
        >
          <option value="">{t("admin:users.anyStatus")}</option>
          <option value="true">{t("admin:users.active")}</option>
          <option value="false">{t("admin:users.deactivated")}</option>
        </select>
        <select
          aria-label={t("admin:users.role")}
          className={SELECT}
          value={role}
          onChange={(event) => changeFilter(() => setRole(event.target.value))}
        >
          <option value="">{t("admin:users.anyRole")}</option>
          {ROLES.map((item) => (
            <option key={item} value={item}>
              {roleLabel(item, t)}
            </option>
          ))}
        </select>
      </div>

      {error ? (
        <p role="alert" className="text-destructive">
          {t("admin:users.failed")} {messageText(error.message, t)}
        </p>
      ) : null}

      {isPending ? (
        <Skeleton className="h-48 w-full" aria-label={t("admin:users.loading")} />
      ) : data ? (
        <>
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
                {data.content.map((user) => (
                  <tr key={user.id} className="border-b last:border-0">
                    <td className="max-w-72 min-w-56 px-3 py-2">
                      <Link
                        to="/admin/users/$id"
                        params={{ id: user.id }}
                        className="block rounded-lg outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <UserCell user={user} />
                      </Link>
                    </td>
                    <td className="px-3 py-2">
                      {user.roles.map((item) => roleLabel(item, t)).join(", ")}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap items-center gap-x-3">
                        <span className={user.active ? "" : "text-destructive"}>
                          {user.active ? t("admin:users.active") : t("admin:users.deactivated")}
                        </span>
                        {user.online ? <OnlineBadge /> : null}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {dateTime(user.lastLoginAt, t, language)}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {user.active && !user.roles.includes(ADMIN_ROLE) ? (
                        <Button variant="outline" size="sm" onClick={() => handleSignInAs(user)}>
                          {t("admin:users.signInAs")}
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.content.length === 0 ? (
              <p className="p-6 text-center text-muted-foreground">{t("admin:users.none")}</p>
            ) : null}
          </div>
          <Pager page={data} onPage={setPage} />
        </>
      ) : null}
    </div>
  );
}
