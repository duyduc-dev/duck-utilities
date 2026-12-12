import { createFileRoute } from "@tanstack/react-router";
import { UsersPage } from "@/app/Admin/Users";

export const Route = createFileRoute("/_main/admin/users/")({
  component: UsersPage,
});
