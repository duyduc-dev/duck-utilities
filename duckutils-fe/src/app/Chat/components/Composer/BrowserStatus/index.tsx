import { GlobeIcon, XIcon } from "@phosphor-icons/react";
import { Button } from "@/components/Button";
import type { BrowserConnection } from "@/hooks/useBrowserConnection";
import { EXTENSION_INSTALL_URL, isBrowserEnabled } from "@/lib/browser/constants";
import { useT } from "@/i18n";

interface BrowserStatusProps {
  browser: BrowserConnection;
}

/** Above the box, only when the extension was not found: what it is for and, if set, where to get it. */
export function BrowserStatus({ browser }: BrowserStatusProps) {
  const { t } = useT();

  // nothing is shown while the browser is connected, or when the feature is off
  if (!isBrowserEnabled() || browser.connected || browser.hintClosed) return null;
  return (
    <div className="flex w-fit max-w-full items-center gap-1 text-xs text-muted-foreground">
      <GlobeIcon aria-hidden className="size-3.5 shrink-0" />
      <span>{t("chat:browser.hint")}</span>
      {EXTENSION_INSTALL_URL ? (
        <a
          href={EXTENSION_INSTALL_URL}
          target="_blank"
          rel="noreferrer"
          className="shrink-0 font-medium text-foreground underline underline-offset-2"
        >
          {t("chat:browser.install")}
        </a>
      ) : null}
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={t("chat:browser.hintClose")}
        onClick={browser.closeHint}
      >
        <XIcon aria-hidden />
      </Button>
    </div>
  );
}
