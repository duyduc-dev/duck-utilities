import { ArrowCounterClockwiseIcon, CheckIcon, CopyIcon } from "@phosphor-icons/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import { cn } from "@duckutils/ui-kit/lib/utils";
import { useCopy } from "@/hooks/useCopy";
import { useT } from "@/i18n";
import type { TextKey } from "@/i18n/models";
import type { Shows } from "@/containers/SettingsDialog/models";
import { SettingRow } from "@/containers/SettingsDialog/SettingRow";
import { useBrowserPairing } from "./hooks/useBrowserPairing";

const STEP_KEYS: TextKey[] = [
  "settings:browser.step1",
  "settings:browser.step2",
  "settings:browser.step3",
];

/** Desktop only: links the browser extension to this app with a code, and shows whether it is linked. */
export function BrowserSection({ shows }: { shows: Shows }) {
  const { t } = useT();
  const copy = useCopy();
  const { status, code, failed, reset } = useBrowserPairing();

  function handleCopy() {
    if (code) copy.copy(code);
  }

  function handleReset() {
    void reset();
  }

  return (
    <>
      {shows("settings:browser.status") ? (
        <SettingRow label={t("settings:browser.status")} hint={t("settings:browser.statusHint")}>
          <span
            role="status"
            className="inline-flex h-[22px] items-center gap-1.5 rounded-full bg-glass-strong px-2.5 text-xs font-medium"
          >
            <span
              aria-hidden
              className={cn(
                "size-1.5 rounded-full",
                status.connected ? "bg-success" : "bg-muted-foreground",
              )}
            />
            {t(status.connected ? "settings:browser.connected" : "settings:browser.disconnected")}
          </span>
        </SettingRow>
      ) : null}
      {shows("settings:browser.code") ? (
        <SettingRow label={t("settings:browser.code")} hint={t("settings:browser.codeHint")}>
          {failed && !code ? (
            <span role="alert" className="text-destructive">
              {t("settings:browser.error")}
            </span>
          ) : (
            <code className="rounded-lg border border-edge bg-glass-strong px-3 py-1 text-base font-semibold tracking-[0.2em]">
              {code ?? t("settings:browser.codeLoading")}
            </code>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={!code}
            aria-label={copy.copied ? t("common:actions.copied") : t("settings:browser.copyCode")}
            onClick={handleCopy}
          >
            {copy.copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
          </Button>
        </SettingRow>
      ) : null}
      {shows("settings:browser.stepsTitle") ? (
        <div className="py-4">
          <p className="text-sm font-medium">{t("settings:browser.stepsTitle")}</p>
          <ol className="mt-2 flex list-decimal flex-col gap-1 rounded-2xl border border-edge bg-glass-strong py-3 pr-4 pl-9 text-muted-foreground shadow-[var(--highlight)]">
            {STEP_KEYS.map((key) => (
              <li key={key}>{t(key)}</li>
            ))}
          </ol>
        </div>
      ) : null}
      {shows("settings:browser.reset") ? (
        <SettingRow label={t("settings:browser.reset")} hint={t("settings:browser.resetHint")}>
          <Button variant="outline" size="sm" onClick={handleReset}>
            <ArrowCounterClockwiseIcon aria-hidden />
            {t("settings:browser.resetAction")}
          </Button>
        </SettingRow>
      ) : null}
    </>
  );
}
