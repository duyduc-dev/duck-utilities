import { createFileRoute } from "@tanstack/react-router";
import { ClaudeAgentsPage } from "@/app/Admin/ClaudeAgents";

export const Route = createFileRoute("/_main/admin/claude-agents")({
  component: ClaudeAgentsPage,
});
