import { TicketIcon } from "@phosphor-icons/react";
import type { UsageUser } from "@/api/admin/models";
import { ResetGroupCard } from "@/containers/ResetGroupCard";
import { useT } from "@/i18n";
import { groupResets } from "@/utilities/usageLimit";
import { GiveResets } from "./GiveResets";
import { RemoveActions } from "./RemoveActions";

interface UserResetsProps {
  user: UsageUser;
}

export function UserResets({ user }: UserResetsProps) {
  const { t } = useT();
  const groups = groupResets(user.resets);

  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-semibold">{t("admin:limits.resets")}</h3>
      {groups.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-5 text-center text-muted-foreground">
          <TicketIcon aria-hidden className="size-6" />
          <p>{t("admin:limits.noResets")}</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {groups.map((group) => (
            <ResetGroupCard key={group.key} group={group}>
              <RemoveActions group={group} />
            </ResetGroupCard>
          ))}
        </ul>
      )}
      <GiveResets userId={user.userId} />
    </div>
  );
}
