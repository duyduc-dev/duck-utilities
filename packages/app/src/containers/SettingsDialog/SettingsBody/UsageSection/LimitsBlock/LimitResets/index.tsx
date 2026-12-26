import { TicketIcon } from "@phosphor-icons/react";
import type { UsageLimits } from "@/api/usage/models";
import { Button } from "@duckutils/ui-kit/components/Button";
import { ResetGroupCard } from "@/containers/ResetGroupCard";
import { useConfirmReset } from "@/hooks/useConfirmReset";
import { useT } from "@/i18n";
import { describeReset, groupResets } from "@/utilities/usageLimit";
import { usageNow } from "./service";

interface LimitResetsProps {
  limits: UsageLimits;
  /** When the limits were read. */
  updatedAt: number;
}

export function LimitResets({ limits, updatedAt }: LimitResetsProps) {
  const { t } = useT();
  const confirmReset = useConfirmReset();
  const groups = groupResets(limits.resets);

  return (
    <div className="py-4">
      <h3 className="text-title font-semibold">{t("settings:limits.resets")}</h3>
      {groups.length === 0 ? (
        <div className="mt-2 flex flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-6 text-center text-muted-foreground">
          <TicketIcon aria-hidden className="size-6" />
          <p>{t("settings:limits.noResets")}</p>
        </div>
      ) : (
        <ul className="mt-2 flex flex-col gap-2">
          {groups.map((group) => (
            <ResetGroupCard
              key={group.key}
              group={group}
              detail={usageNow(limits, group.scope, updatedAt, t)}
              warning={describeReset(limits, group.scope, updatedAt, [], t).warning}
            >
              <Button variant="outline" size="sm" onClick={() => confirmReset(group.resets[0])}>
                {t(group.resets.length > 1 ? "settings:limits.useOne" : "settings:limits.use")}
              </Button>
            </ResetGroupCard>
          ))}
        </ul>
      )}
    </div>
  );
}
