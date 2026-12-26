import { createFileRoute } from "@tanstack/react-router";
import { ServerHealthPage } from "@/app/Admin/ServerHealth";

export const Route = createFileRoute("/_main/admin/server")({
  component: ServerHealthPage,
});
