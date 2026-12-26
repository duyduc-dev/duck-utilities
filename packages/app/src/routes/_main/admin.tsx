import { createFileRoute } from "@tanstack/react-router";
import { AdminLayout } from "@/app/Admin/Guard";

export const Route = createFileRoute("/_main/admin")({
  component: AdminLayout,
});
