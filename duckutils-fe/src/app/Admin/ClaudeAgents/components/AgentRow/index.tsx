import { Link } from "@tanstack/react-router";
import type { ClaudeAgent } from "@/api/admin/models";
import { Button } from "@/components/Button";
import { useT } from "@/i18n";

interface AgentRowProps {
  agent: ClaudeAgent;
  onStop: (name: string) => void;
}

export function AgentRow({ agent, onStop }: AgentRowProps) {
  const { t } = useT();
  const idleMinutes = Math.floor(agent.idleSeconds / 60);

  function handleStop() {
    onStop(agent.name);
  }

  return (
    <tr className="border-b last:border-0">
      <td className="px-3 py-2 font-mono">{agent.name}</td>
      <td className="px-3 py-2 font-mono">
        {agent.conversationId ? (
          <Link
            to="/admin/conversations/$id"
            params={{ id: agent.conversationId }}
            className="rounded-lg outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            {agent.conversationId}
          </Link>
        ) : (
          "—"
        )}
      </td>
      <td className="px-3 py-2">
        {agent.state}
        {agent.busy ? (
          <span className="ml-2 font-medium">{t("admin:claudeAgents.busy")}</span>
        ) : null}
      </td>
      <td className="px-3 py-2">{agent.model ?? "—"}</td>
      <td className="px-3 py-2 text-muted-foreground tabular-nums">
        {idleMinutes > 0
          ? t("admin:claudeAgents.idleMinutes", { count: idleMinutes })
          : t("admin:claudeAgents.idleSeconds", { count: agent.idleSeconds })}
      </td>
      <td className="px-3 py-2 text-right">
        <Button
          variant="outline"
          size="sm"
          disabled={agent.busy}
          aria-label={t("admin:claudeAgents.stopNamed", { name: agent.name })}
          onClick={handleStop}
        >
          {t("admin:claudeAgents.stop")}
        </Button>
      </td>
    </tr>
  );
}
