import { Skeleton } from "@duckutils/ui-kit/components/Skeleton";
import { useT } from "@/i18n";
import { useUsageSettings } from "@/queries/admin/usage-settings";
import { useSetUsageSettings } from "@/queries/admin/usage-change";
import { messageText } from "@/utilities/message";
import { LimitsForm } from "../LimitsForm";

export function DefaultLimits() {
  const { t } = useT();
  const settings = useUsageSettings();
  const save = useSetUsageSettings();
  const failure = save.error ?? settings.error;

  return (
    <section aria-label={t("admin:limits.defaults")} className="rounded-xl border p-4">
      <h2 className="text-title font-semibold">{t("admin:limits.defaults")}</h2>
      <p className="mb-3 text-muted-foreground">{t("admin:limits.defaultsHint")}</p>
      {settings.isPending ? (
        <Skeleton className="h-12 w-full" aria-label={t("admin:loading")} />
      ) : null}
      {settings.data ? (
        // the fields start again from what was saved
        <LimitsForm
          key={`${settings.data.sessionTokenLimit} ${settings.data.weeklyTokenLimit}`}
          initial={settings.data}
          saving={save.isPending}
          onSave={(limits) => save.mutate(limits)}
        />
      ) : null}
      {failure ? (
        <p role="alert" className="mt-2 text-destructive">
          {messageText(failure.message, t)}
        </p>
      ) : null}
      {save.isSuccess ? (
        <p role="status" className="mt-2 text-muted-foreground">
          {t("admin:limits.saved")}
        </p>
      ) : null}
    </section>
  );
}
