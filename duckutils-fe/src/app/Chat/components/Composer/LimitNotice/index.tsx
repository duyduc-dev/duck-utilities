import type { LimitReached } from "@/api/usage/models";
import { Button } from "@/components/Button";
import { useHashRoute } from "@/hashRoutes/useHashRoute";
import { useT } from "@/i18n";
import { formatMoment } from "@/utilities/usageLimit";

/** Why the message was not taken, until when, and where to see the usage. */
export function LimitNotice({ limit }: { limit: LimitReached }) {
  const { t, language } = useT();
  const { open } = useHashRoute();

  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive px-2.5 py-2"
    >
      <p>
        <span className="text-destructive">{t(`chat:limit.${limit.scope}`)}</span>{" "}
        {limit.resetsAt
          ? t("chat:limit.resetsAt", { time: formatMoment(limit.resetsAt, language) })
          : null}
      </p>
      <Button variant="link" size="sm" onClick={() => void open("settings", "usage")}>
        {t("chat:limit.seeUsage")}
      </Button>
    </div>
  );
}
