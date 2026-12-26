import { createFileRoute } from "@tanstack/react-router";
import { DashboardPage } from "@/app/Dashboard";

export const Route = createFileRoute("/_main/")({
  component: DashboardPage,
});
