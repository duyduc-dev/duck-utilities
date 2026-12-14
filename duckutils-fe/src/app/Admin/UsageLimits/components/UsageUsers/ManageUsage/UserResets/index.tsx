import { useState, type SubmitEvent } from "react";
import type { UsageUser } from "@/api/admin/models";
import type { UsageScope } from "@/api/usage/models";
import { Button } from "@/components/Button";
import { Input } from "@/components/Input";
import { useT } from "@/i18n";
import { useGiveResets, useRemoveReset } from "@/queries/admin/usage-change";
import { messageText } from "@/utilities/message";
import { formatMoment } from "@/utilities/usageLimit";
import { inAWeek, localInput } from "./service";

const SCOPES: UsageScope[] = ["session", "week"];
const MAX_AT_ONCE = 20;

export function UserResets({ user }: { user: UsageUser }) {
  const { t, language } = useT();
  const give = useGiveResets();
  const remove = useRemoveReset();
  const [scope, setScope] = useState<UsageScope>("session");
  const [expiresAt, setExpiresAt] = useState(inAWeek);
  const [count, setCount] = useState("1");
  const [earliest] = useState(() => localInput(new Date()));
  const failure = give.error ?? remove.error;

  function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    const expires = new Date(expiresAt).toISOString();
    give.mutate({ id: user.userId, resets: { scope, expiresAt: expires, count: Number(count) } });
  }

  return (
    <div>
      <h3 className="font-semibold">{t("admin:limits.resets")}</h3>
      {user.resets.length === 0 ? (
        <p className="text-muted-foreground">{t("admin:limits.noResets")}</p>
      ) : (
        <ul className="mt-1 flex max-h-40 flex-col gap-1 overflow-y-auto">
          {user.resets.map((reset) => (
            <li key={reset.id} className="flex items-center justify-between gap-3">
              <span>
                <span className="font-medium">{t(`settings:limits.scope.${reset.scope}`)}</span>{" "}
                <span className="text-muted-foreground">
                  {t("settings:limits.expires", {
                    time: formatMoment(reset.expiresAt, language),
                  })}
                </span>
              </span>
              <Button
                variant="ghost"
                size="sm"
                disabled={remove.isPending}
                onClick={() => remove.mutate(reset.id)}
              >
                {t("admin:limits.remove")}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={handleSubmit} className="mt-3 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          <span className="font-medium">{t("admin:limits.scope")}</span>
          <select
            value={scope}
            onChange={(event) => setScope(event.target.value as UsageScope)}
            className="h-8 rounded-lg border border-input bg-transparent px-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50 dark:bg-input/30"
          >
            {SCOPES.map((item) => (
              <option key={item} value={item}>
                {t(`settings:limits.scope.${item}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-medium">{t("admin:limits.expiresAt")}</span>
          <Input
            type="datetime-local"
            required
            min={earliest}
            value={expiresAt}
            onChange={(event) => setExpiresAt(event.target.value)}
            className="w-48"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-medium">{t("admin:limits.count")}</span>
          <Input
            type="number"
            required
            min={1}
            max={MAX_AT_ONCE}
            step={1}
            value={count}
            onChange={(event) => setCount(event.target.value)}
            className="w-20"
          />
        </label>
        <Button type="submit" disabled={give.isPending}>
          {t("admin:limits.give")}
        </Button>
      </form>
      {failure ? (
        <p role="alert" className="mt-2 text-destructive">
          {messageText(failure.message, t)}
        </p>
      ) : null}
    </div>
  );
}
