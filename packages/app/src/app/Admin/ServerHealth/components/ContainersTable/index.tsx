import type { ServerContainer } from "@/api/admin/models";
import { useT } from "@/i18n";
import { formatSize } from "@/utilities/attachments";

interface ContainersTableProps {
  containers: ServerContainer[];
}

export function ContainersTable({ containers }: ContainersTableProps) {
  const { t, language } = useT();

  return (
    <div className="overflow-x-auto rounded-xl border">
      <table className="w-full text-left">
        <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2 font-medium">{t("admin:server.container")}</th>
            <th className="px-3 py-2 font-medium">{t("admin:server.state")}</th>
            <th className="px-3 py-2 font-medium">{t("admin:server.memory")}</th>
            <th className="px-3 py-2 font-medium">{t("admin:server.cpu")}</th>
          </tr>
        </thead>
        <tbody>
          {containers.map((container) => (
            <tr key={container.name} className="border-b last:border-0">
              <td className="px-3 py-2 font-mono">{container.name}</td>
              <td
                className={`px-3 py-2 ${container.state === "running" ? "" : "text-destructive"}`}
              >
                {container.state}
              </td>
              <td className="px-3 py-2 tabular-nums">
                {formatSize(container.memoryBytes, language)}
                {container.memoryLimitBytes > 0 ? (
                  <span className="text-muted-foreground">
                    {" / "}
                    {formatSize(container.memoryLimitBytes, language)}
                  </span>
                ) : null}
              </td>
              <td className="px-3 py-2 tabular-nums">
                {container.cpuPercent.toLocaleString(language, { maximumFractionDigits: 1 })}%
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {containers.length === 0 ? (
        <p className="p-6 text-center text-muted-foreground">{t("admin:server.noContainers")}</p>
      ) : null}
    </div>
  );
}
