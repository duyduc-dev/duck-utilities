import { useT } from "@/i18n";
import { DefaultLimits } from "./components/DefaultLimits";
import { UsageUsers } from "./components/UsageUsers";

export function UsageLimitsPage() {
  const { t } = useT();
  return (
    <div className="flex min-w-0 flex-col gap-6 p-4 lg:p-6">
      <div>
        <h1 className="text-[28px]/9 font-semibold tracking-[-0.02em]">
          {t("admin:limits.title")}
        </h1>
        <p className="text-muted-foreground">{t("admin:limits.hint")}</p>
      </div>
      <DefaultLimits />
      <UsageUsers />
    </div>
  );
}
