import type { UsageCounts } from "@/api/usage/models";
import { useT } from "@/i18n";

export function UsageCountList({ counts }: { counts: UsageCounts }) {
  const { t, language } = useT();

  return (
    <dl className="flex gap-4 text-right">
      {(["chats", "messages", "documents"] as const).map((name) => (
        <div key={name} className="flex min-w-16 flex-col-reverse">
          <dt className="text-muted-foreground">{t(`settings:usage.${name}`)}</dt>
          <dd className="text-sm font-semibold">{counts[name].toLocaleString(language)}</dd>
        </div>
      ))}
    </dl>
  );
}
