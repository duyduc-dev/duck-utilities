import { useT } from "@/i18n";
import { formatSize } from "@/utilities/attachments";

interface UsageBarProps {
  label: string;
  usedBytes: number;
  totalBytes: number;
}

export function UsageBar({ label, usedBytes, totalBytes }: UsageBarProps) {
  const { t, language } = useT();
  // a server without swap has a total of 0
  const percent = totalBytes > 0 ? Math.min(100, Math.round((usedBytes / totalBytes) * 100)) : 0;

  return (
    <div className="flex flex-col gap-2 rounded-xl border p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">{label}</h2>
        <span className="text-muted-foreground tabular-nums">{percent}%</span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-2 overflow-hidden rounded-full bg-muted"
      >
        <div
          className={`h-full rounded-full ${percent >= 90 ? "bg-destructive" : "bg-primary"}`}
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="text-muted-foreground tabular-nums">
        {t("admin:server.used", {
          used: formatSize(usedBytes, language),
          total: formatSize(totalBytes, language),
        })}
      </p>
    </div>
  );
}
