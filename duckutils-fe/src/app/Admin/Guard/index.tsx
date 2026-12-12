import { Navigate, Outlet } from "@tanstack/react-router";
import { Skeleton } from "@/components/Skeleton";
import { useCurrentUser } from "@/queries/auth/authUser";
import { AdminTabs } from "@/app/Admin/components/AdminTabs";
import { ADMIN_ROLE } from "@/app/Admin/constants";

/** The admin pages, for admins only. The server decides too: this only keeps the others from a page of errors. */
export function AdminLayout() {
  const { data: user, isPending } = useCurrentUser();

  if (isPending) return <Skeleton className="m-6 h-32" aria-label="Loading" />;
  if (!user?.roles.includes(ADMIN_ROLE)) return <Navigate to="/" replace />;

  return (
    <>
      <AdminTabs />
      <Outlet />
    </>
  );
}
