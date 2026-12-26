import dayjs from "@/lib/dayjs";
import { lazy, Suspense, useState, type SubmitEvent } from "react";
import type { ResetScope } from "@/api/usage/models";
import { Button } from "@duckutils/ui-kit/components/Button";
import { Skeleton } from "@duckutils/ui-kit/components/Skeleton";
import { localInput } from "@/app/Admin/UsageLimits/components/UsageUsers/ManageUsage/UserResets/GiveResets/DateTimePicker/service";
import { useT } from "@/i18n";
import { useGiveResets } from "@/queries/admin/usage-change";
import { messageText } from "@/utilities/message";
import { RESET_SCOPES } from "@/utilities/usageLimit";
import { ChoiceGroup } from "./ChoiceGroup";
import type { ExpiryChoice } from "./models";
import { QuantityStepper } from "./QuantityStepper";
import { expiryOf, inAWeek } from "./service";

const QUICK_DAYS: ExpiryChoice[] = ["1", "7", "30"];
const MAX_AT_ONCE = 20;

// the calendar is loaded once a date of their own is asked for
const DateTimePicker = lazy(
  () =>
    import("@/app/Admin/UsageLimits/components/UsageUsers/ManageUsage/UserResets/GiveResets/DateTimePicker"),
);

interface GiveResetsProps {
  userId: string;
}

export function GiveResets({ userId }: GiveResetsProps) {
  const { t, language } = useT();
  const give = useGiveResets();
  const [scope, setScope] = useState<ResetScope>("session");
  const [expiry, setExpiry] = useState<ExpiryChoice>("7");
  const [custom, setCustom] = useState(inAWeek);
  const [count, setCount] = useState("1");
  const [past, setPast] = useState(false);
  const [earliest] = useState(() => localInput());
  const total = Number(count);
  const days = new Intl.NumberFormat(language, { style: "unit", unit: "day", unitDisplay: "long" });

  function handleExpiry(next: ExpiryChoice) {
    setExpiry(next);
    setPast(false);
  }

  function handleCustom(next: string) {
    setCustom(next);
    setPast(false);
  }

  function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    const expiresAt = expiryOf(expiry, custom);
    const passed = !dayjs(expiresAt).isAfter(dayjs());
    setPast(passed);
    if (passed) return;
    const resets = { scope, expiresAt, count: total };
    give.mutate({ id: userId, resets });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3 rounded-xl border bg-muted/30 p-3">
      <ChoiceGroup
        label={t("admin:limits.scope")}
        value={scope}
        choices={RESET_SCOPES.map((value) => ({
          value,
          label: t(`settings:limits.scope.${value}`),
        }))}
        onChange={setScope}
      />
      <div className="flex flex-wrap items-end gap-2">
        <ChoiceGroup
          label={t("admin:limits.expiresAt")}
          value={expiry}
          choices={[
            ...QUICK_DAYS.map((value) => ({ value, label: days.format(Number(value)) })),
            { value: "custom", label: t("admin:limits.customDate") },
          ]}
          onChange={handleExpiry}
        />
        {expiry === "custom" ? (
          <Suspense fallback={<Skeleton className="h-8 w-72" />}>
            <DateTimePicker
              dateLabel={t("admin:limits.expiryDate")}
              timeLabel={t("admin:limits.expiryTime")}
              value={custom}
              earliest={earliest}
              onChange={handleCustom}
            />
          </Suspense>
        ) : null}
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <QuantityStepper
          label={t("admin:limits.count")}
          value={count}
          max={MAX_AT_ONCE}
          onChange={setCount}
        />
        <Button type="submit" disabled={give.isPending}>
          {total === 1 ? t("admin:limits.giveOne") : t("admin:limits.giveMany", { total: count })}
        </Button>
      </div>
      {past ? (
        <p role="alert" className="text-destructive">
          {t("admin:limits.pastExpiry")}
        </p>
      ) : null}
      {give.error ? (
        <p role="alert" className="text-destructive">
          {messageText(give.error.message, t)}
        </p>
      ) : null}
    </form>
  );
}
