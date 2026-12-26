import { Navigate, Outlet } from "@tanstack/react-router";
import { Skeleton } from "@duckutils/ui-kit/components/Skeleton";
import { useCurrentUser } from "@/queries/auth/authUser";
import { AdminTabs } from "@/app/Admin/Guard/AdminTabs";
import { ADMIN_ROLE } from "@/app/Admin/constants";
import { useT } from "@/i18n";

/** The admin pages, for admins only. The server decides too: this only keeps the others from a page of errors. */
export function AdminLayout() {
  const { t } = useT();
  const { data: user, isPending } = useCurrentUser();

  if (isPending) return <Skeleton className="m-6 h-32" aria-label={t("admin:loading")} />;
  if (!user?.roles.includes(ADMIN_ROLE)) return <Navigate to="/" replace />;

  return (
    <>
      <AdminTabs />
      <Outlet />
    </>
  );
}
