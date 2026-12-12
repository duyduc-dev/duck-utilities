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
import { Pager } from "@/app/Admin/components/Pager";
import { UserCell } from "@/app/Admin/components/UserCell";
import { ADMIN_ROLE, ROLES } from "@/app/Admin/constants";
import { dateTime, fullName, roleLabel } from "@/app/Admin/service";

const SELECT =
  "h-8 rounded-lg border border-input bg-transparent px-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50 dark:bg-input/30";

export function UsersPage() {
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
      title: `Sign in as ${fullName(user)}?`,
      description: "Everything you do is done as this user, until you go back to your account.",
      confirmLabel: "Sign in as user",
      onConfirm: () => impersonate(user.id),
    });
  }

  return (
    <div className="flex min-w-0 flex-col gap-4 p-4 lg:p-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Users</h1>
        <p className="text-muted-foreground">Find a user, change their access, or sign in as them</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative w-full max-w-sm">
          <MagnifyingGlassIcon
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label="Search users"
            placeholder="Search by name or email"
            value={search}
            onChange={(event) => changeFilter(() => setSearch(event.target.value))}
            className="pl-8"
          />
        </div>
        <select
          aria-label="Status"
          className={SELECT}
          value={status}
          onChange={(event) =>
            changeFilter(() => setStatus(event.target.value as UserFilter["active"]))
          }
        >
          <option value="">Any status</option>
          <option value="true">Active</option>
          <option value="false">Deactivated</option>
        </select>
        <select
          aria-label="Role"
          className={SELECT}
          value={role}
          onChange={(event) => changeFilter(() => setRole(event.target.value))}
        >
          <option value="">Any role</option>
          {ROLES.map((item) => (
            <option key={item} value={item}>
              {roleLabel(item)}
            </option>
          ))}
        </select>
      </div>

      {error ? (
        <p role="alert" className="text-destructive">
          Could not load users. {error.message}
        </p>
      ) : null}

      {isPending ? (
        <Skeleton className="h-48 w-full" aria-label="Loading users" />
      ) : data ? (
        <>
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full text-left">
              <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">User</th>
                  <th className="px-3 py-2 font-medium">Roles</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 font-medium">Last login</th>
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
                    <td className="px-3 py-2">{user.roles.map(roleLabel).join(", ")}</td>
                    <td className="px-3 py-2">
                      <span className={user.active ? "" : "text-destructive"}>
                        {user.active ? "Active" : "Deactivated"}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">{dateTime(user.lastLoginAt)}</td>
                    <td className="px-3 py-2 text-right">
                      {user.active && !user.roles.includes(ADMIN_ROLE) ? (
                        <Button variant="outline" size="sm" onClick={() => handleSignInAs(user)}>
                          Sign in as
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.content.length === 0 ? (
              <p className="p-6 text-center text-muted-foreground">No users match.</p>
            ) : null}
          </div>
          <Pager page={data} onPage={setPage} />
        </>
      ) : null}
    </div>
  );
}
