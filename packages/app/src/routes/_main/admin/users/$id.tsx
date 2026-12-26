import { createFileRoute } from "@tanstack/react-router";
import { UserDetailPage } from "@/app/Admin/UserDetail";

export const Route = createFileRoute("/_main/admin/users/$id")({
  component: UserRoute,
});

function UserRoute() {
  const { id } = Route.useParams();

  return <UserDetailPage id={id} />;
}
