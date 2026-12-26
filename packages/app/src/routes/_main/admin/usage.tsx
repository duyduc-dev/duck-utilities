import { createFileRoute } from "@tanstack/react-router";
import { UsageLimitsPage } from "@/app/Admin/UsageLimits";

export const Route = createFileRoute("/_main/admin/usage")({
  component: UsageLimitsPage,
});
