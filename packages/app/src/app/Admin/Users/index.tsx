import { useState } from "react";
import { impersonate } from "@/api/admin";
import type { AdminUser, UserFilter } from "@/api/admin/models";
import { ModalId } from "@/containers/ModalRoot/models";
import { selectOpenModal } from "@/containers/ModalRoot/selectors";
import { useModalStore } from "@/hooks/useModalStore";
import { Skeleton } from "@duckutils/ui-kit/components/Skeleton";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useAdminUsers } from "@/queries/admin/users";
import { Pager } from "@/app/Admin/components/Pager";
import { fullName } from "@/app/Admin/service";
import { useT } from "@/i18n";
import { UsersFilters } from "./components/UsersFilters";
import { UsersTable } from "./components/UsersTable";
import { messageText } from "@/utilities/message";

export function UsersPage() {
  const { t } = useT();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<UserFilter["active"]>("");
  const [role, setRole] = useState("");
  const [page, setPage] = useState(0);
  const openModal = useModalStore(selectOpenModal);
  const query = useDebouncedValue(search.trim());
  const { data, error, isPending } = useAdminUsers({ query, active: status, role, page });

  // a new filter starts at the first page
  function handleSearch(next: string) {
    setSearch(next);
    setPage(0);
  }

  function handleStatus(next: UserFilter["active"]) {
    setStatus(next);
    setPage(0);
  }

  function handleRole(next: string) {
    setRole(next);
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
        <h1 className="text-[28px]/9 font-semibold tracking-[-0.02em]">{t("admin:users.title")}</h1>
        <p className="text-muted-foreground">{t("admin:users.hint")}</p>
      </div>

      <UsersFilters
        search={search}
        status={status}
        role={role}
        onSearch={handleSearch}
        onStatus={handleStatus}
        onRole={handleRole}
      />

      {error ? (
        <p role="alert" className="text-destructive">
          {t("admin:users.failed")} {messageText(error.message, t)}
        </p>
      ) : null}

      {isPending ? (
        <Skeleton className="h-48 w-full" aria-label={t("admin:users.loading")} />
      ) : data ? (
        <>
          <UsersTable users={data.content} onSignInAs={handleSignInAs} />
          <Pager page={data} onPage={setPage} />
        </>
      ) : null}
    </div>
  );
}
