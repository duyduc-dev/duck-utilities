import { createFileRoute } from "@tanstack/react-router";
import { ToolsPage } from "@/app/Tools";

export const Route = createFileRoute("/_main/tools/")({
  component: ToolsPage,
});
