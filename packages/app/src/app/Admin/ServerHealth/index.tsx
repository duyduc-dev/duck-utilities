import { Skeleton } from "@duckutils/ui-kit/components/Skeleton";
import { useT } from "@/i18n";
import { ApiError } from "@/lib/http";
import { useServerHealth } from "@/queries/admin/server-health";
import { sayError } from "@/utilities/errorText";
import { messageText } from "@/utilities/message";
import { ContainersTable } from "./components/ContainersTable";
import { UsageBar } from "./components/UsageBar";

export function ServerHealthPage() {
  const { t } = useT();
  const { data, error, isPending } = useServerHealth();
  const isUnavailable = error instanceof ApiError && error.httpStatus === 503;

  return (
    <div className="flex min-w-0 flex-col gap-4 p-4 lg:p-6">
      <div>
        <h1 className="text-[28px]/9 font-semibold tracking-[-0.02em]">
          {t("admin:server.title")}
        </h1>
        <p className="text-muted-foreground">{t("admin:server.hint")}</p>
      </div>

      {error ? (
        <p role="alert" className="text-destructive">
          {isUnavailable
            ? t("admin:server.unavailable")
            : `${t("admin:server.failed")} ${messageText(sayError(error), t)}`}
        </p>
      ) : null}

      {isPending ? (
        <Skeleton className="h-48 w-full" aria-label={t("admin:server.loading")} />
      ) : null}

      {data ? (
        <>
          <p className="text-muted-foreground">{t("admin:server.cpus", { count: data.cpus })}</p>
          <div className="grid gap-3 md:grid-cols-3">
            <UsageBar
              label={t("admin:server.ram")}
              usedBytes={data.memory.totalBytes - data.memory.availableBytes}
              totalBytes={data.memory.totalBytes}
            />
            <UsageBar
              label={t("admin:server.swap")}
              usedBytes={data.memory.swapUsedBytes}
              totalBytes={data.memory.swapTotalBytes}
            />
            <UsageBar
              label={t("admin:server.disk")}
              usedBytes={data.disk.usedBytes}
              totalBytes={data.disk.totalBytes}
            />
          </div>
          <ContainersTable containers={data.containers} />
        </>
      ) : null}
    </div>
  );
}
