import { useState } from "react";
import {
  FeatureFlagAudience,
  type AdminFeatureFlag,
  type FlagUser,
} from "@/api/featureFlags/models";
import { Button } from "@duckutils/ui-kit/components/Button";
import { Switch } from "@duckutils/ui-kit/components/Switch";
import { OptionSelect } from "@/containers/OptionSelect";
import { useT } from "@/i18n";
import { dateTime } from "@/app/Admin/service";
import { UserPicker } from "./UserPicker";

interface FlagRowProps {
  flag: AdminFeatureFlag;
  saving: boolean;
  /** Sends the whole state of the flag. */
  onSave: (change: { enabled: boolean; audience: FeatureFlagAudience; userIds: string[] }) => void;
}

export function FlagRow({ flag, saving, onSave }: FlagRowProps) {
  const { t, language } = useT();
  const [audience, setAudience] = useState(flag.audience);
  const [users, setUsers] = useState<FlagUser[]>(flag.users);

  const usesList = audience !== FeatureFlagAudience.All;
  // the list means nothing for everyone, so it is not sent
  const userIds = usesList ? users.map((user) => user.id) : [];

  // is the editor different from what is saved
  const savedIds =
    flag.audience === FeatureFlagAudience.All ? [] : flag.users.map((user) => user.id);
  const isSameList =
    userIds.length === savedIds.length && userIds.every((id) => savedIds.includes(id));
  const isChanged = audience !== flag.audience || !isSameList;

  const savedCount = savedIds.length;
  let summary = t("admin:flags.summary.all");
  if (flag.audience === FeatureFlagAudience.OnlyListed) {
    summary = t("admin:flags.summary.only", { count: savedCount });
  } else if (flag.audience === FeatureFlagAudience.AllExceptListed) {
    summary = t("admin:flags.summary.except", { count: savedCount });
  }

  // nobody can use it: the list of an audience of listed users is empty
  const isNobody = audience === FeatureFlagAudience.OnlyListed && users.length === 0;

  return (
    <li className="flex flex-col gap-4 rounded-xl border p-4">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="font-mono font-semibold">{flag.key}</p>
          <p className="text-muted-foreground">{flag.description}</p>
          <p className="text-muted-foreground">
            {t("admin:flags.updated", {
              when: dateTime(flag.updatedAt, t, language),
              by: flag.updatedBy ?? t("admin:flags.database"),
            })}
          </p>
          <p>
            <span className="text-muted-foreground">{t("admin:flags.audienceLabel")}: </span>
            <span className="font-medium">{summary}</span>
          </p>
        </div>
        <Switch
          aria-label={flag.key}
          checked={flag.enabled}
          disabled={saving}
          // the master switch keeps the audience as it was saved
          onCheckedChange={(enabled) =>
            onSave({ enabled, audience: flag.audience, userIds: flag.users.map((user) => user.id) })
          }
        />
      </div>

      {flag.enabled ? null : (
        <p role="status" className="text-muted-foreground">
          {t("admin:flags.offForEveryone")}
        </p>
      )}
      <div className="flex flex-col gap-2 border-t pt-3">
        <OptionSelect<FeatureFlagAudience>
          label={t("admin:flags.audienceFor", { key: flag.key })}
          value={audience}
          options={[
            { value: FeatureFlagAudience.All, label: t("admin:flags.audience.ALL") },
            { value: FeatureFlagAudience.OnlyListed, label: t("admin:flags.audience.ONLY_LISTED") },
            {
              value: FeatureFlagAudience.AllExceptListed,
              label: t("admin:flags.audience.ALL_EXCEPT_LISTED"),
            },
          ]}
          onChange={setAudience}
          className="w-fit min-w-64"
        />
        {usesList ? <UserPicker chosen={users} onChange={setUsers} /> : null}
        {isNobody ? (
          <p role="status" className="text-muted-foreground">
            {t("admin:flags.nobody")}
          </p>
        ) : null}
        <div>
          <Button
            type="button"
            disabled={saving || !isChanged}
            onClick={() => onSave({ enabled: flag.enabled, audience, userIds })}
          >
            {t("admin:flags.save")}
          </Button>
        </div>
      </div>
    </li>
  );
}
