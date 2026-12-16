import { Skeleton } from "@/components/Skeleton";
import { ModalId } from "@/containers/ModalRoot/models";
import { selectOpenModal } from "@/containers/ModalRoot/selectors";
import { useModalStore } from "@/containers/ModalRoot/useModalStore";
import { useT } from "@/i18n";
import { useStopClaudeAgent } from "@/queries/admin/claude-agent-stop";
import { useClaudeAgents } from "@/queries/admin/claude-agents";
import { sayError, UserError } from "@/utilities/errorText";
import { messageText } from "@/utilities/message";
import { AgentRow } from "./components/AgentRow";

export function ClaudeAgentsPage() {
  const { t } = useT();
  const { data, error, isPending } = useClaudeAgents();
  const stop = useStopClaudeAgent();
  const openModal = useModalStore(selectOpenModal);

  function handleStop(name: string) {
    openModal(ModalId.CONFIRM, {
      title: t("admin:claudeAgents.stopTitle", { name }),
      description: t("admin:claudeAgents.stopDescription"),
      confirmLabel: t("admin:claudeAgents.stop"),
      destructive: true,
      // the dialog shows the message it gets, so the server's own one is not passed on
      onConfirm: () =>
        stop.mutateAsync(name).catch((failure) => {
          throw new UserError(sayError(failure));
        }),
    });
  }

  return (
    <div className="flex min-w-0 flex-col gap-4 p-4 lg:p-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">{t("admin:claudeAgents.title")}</h1>
        <p className="text-muted-foreground">{t("admin:claudeAgents.hint")}</p>
      </div>

      {error ? (
        <p role="alert" className="text-destructive">
          {t("admin:claudeAgents.failed")} {messageText(sayError(error), t)}
        </p>
      ) : null}

      {isPending ? (
        <Skeleton className="h-48 w-full" aria-label={t("admin:claudeAgents.loading")} />
      ) : null}

      {data ? (
        <>
          {data.enabled ? null : (
            <p role="status" className="text-muted-foreground">
              {t("admin:claudeAgents.disabled")}
            </p>
          )}
          <p className="text-muted-foreground">
            {t("admin:claudeAgents.summary", {
              running: data.agents.length,
              max: data.maxAgents,
              minutes: data.idleMinutes,
            })}
          </p>
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full text-left">
              <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">{t("admin:claudeAgents.name")}</th>
                  <th className="px-3 py-2 font-medium">{t("admin:claudeAgents.chat")}</th>
                  <th className="px-3 py-2 font-medium">{t("admin:claudeAgents.state")}</th>
                  <th className="px-3 py-2 font-medium">{t("admin:claudeAgents.model")}</th>
                  <th className="px-3 py-2 font-medium">{t("admin:claudeAgents.idle")}</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {data.agents.map((agent) => (
                  <AgentRow key={agent.name} agent={agent} onStop={handleStop} />
                ))}
              </tbody>
            </table>
            {data.agents.length === 0 ? (
              <p className="p-6 text-center text-muted-foreground">
                {t("admin:claudeAgents.empty")}
              </p>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
