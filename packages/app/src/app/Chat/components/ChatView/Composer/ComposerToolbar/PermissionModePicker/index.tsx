import { useState } from "react";
import {
  CaretDownIcon,
  CheckIcon,
  HandPalmIcon,
  LightningIcon,
  WarningIcon,
} from "@phosphor-icons/react";
import { usePlatform } from "@duckutils/platform/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@duckutils/ui-kit/components/DropdownMenu";
import { useBrowserMode } from "@/hooks/useBrowserMode";
import { useHashRoute } from "@/hooks/useHashRoute";
import { useT } from "@/i18n";
import {
  EXTENSION_INSTALL_URL,
  EXTENSION_STORE_URL,
  isBrowserEnabled,
} from "@/lib/browser/constants";
import { BrowserMode } from "@/lib/browser/models";
import { cn } from "@duckutils/ui-kit/lib/utils";
import { FullAccessDialog } from "@/app/Chat/components/ChatView/Composer/ComposerToolbar/PermissionModePicker/FullAccessDialog";

interface PermissionModePickerProps {
  /** The extension answered, so there is nothing to install. */
  browserConnected: boolean;
}

/** How much the assistant may do in the user's browser without asking; only where the browser feature is on. */
export function PermissionModePicker({ browserConnected }: PermissionModePickerProps) {
  const { t } = useT();
  const mode = useBrowserMode((state) => state.mode);
  const setMode = useBrowserMode((state) => state.setMode);
  const [isAsking, setIsAsking] = useState(false);
  // on the desktop the extension is linked with a code, not installed from a store link
  const hasPairing = !!usePlatform().browser?.pairing;
  const { open } = useHashRoute();

  // Full access is only turned on after the user said yes to the question
  function handlePick(value: BrowserMode) {
    if (value === BrowserMode.Full && mode !== BrowserMode.Full) setIsAsking(true);
    else setMode(value);
  }

  function handleConfirm() {
    setMode(BrowserMode.Full);
    setIsAsking(false);
  }

  function handleConnect() {
    void open("settings", "browser");
  }

  function handleCancel() {
    setIsAsking(false);
  }

  if (!isBrowserEnabled()) return null;

  const modes = [
    {
      value: BrowserMode.Manual,
      icon: HandPalmIcon,
      name: t("chat:browser.mode.manual"),
      hint: t("chat:browser.mode.manualHint"),
    },
    {
      value: BrowserMode.Auto,
      icon: LightningIcon,
      name: t("chat:browser.mode.auto"),
      hint: t("chat:browser.mode.autoHint"),
    },
    {
      value: BrowserMode.Full,
      icon: WarningIcon,
      name: t("chat:browser.mode.full"),
      hint: t("chat:browser.mode.fullHint"),
    },
  ];
  const selected = modes.find((item) => item.value === mode) ?? modes[0];
  const isFull = selected.value === BrowserMode.Full;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              aria-label={`${t("chat:browser.mode.title")}: ${selected.name}`}
              className={cn(
                isFull &&
                  "bg-amber-500/15 text-amber-700 hover:bg-amber-500/25 hover:text-amber-700 dark:text-amber-300 dark:hover:text-amber-300",
              )}
            >
              {/* one label only: with Full access on the trigger is the amber pill itself */}
              {isFull ? <WarningIcon aria-hidden weight="fill" /> : <selected.icon aria-hidden />}
              {selected.name}
              <CaretDownIcon aria-hidden />
            </Button>
          }
        />
        <DropdownMenuContent side="top" align="end" className="w-80">
          <DropdownMenuGroup>
            <DropdownMenuLabel>{t("chat:browser.mode.title")}</DropdownMenuLabel>
            {modes.map((item) => (
              <DropdownMenuItem key={item.value} onClick={() => handlePick(item.value)}>
                <span className="flex flex-1 flex-col">
                  <span className="font-medium">{item.name}</span>
                  <span className="text-muted-foreground">{item.hint}</span>
                </span>
                {item.value === mode ? <CheckIcon aria-hidden /> : null}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
          {browserConnected ? null : (
            <>
              <DropdownMenuSeparator />
              {hasPairing ? (
                <DropdownMenuItem onClick={handleConnect}>
                  {t("chat:browser.connect")}
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem
                  render={
                    <a
                      href={EXTENSION_INSTALL_URL || EXTENSION_STORE_URL}
                      target="_blank"
                      rel="noreferrer"
                    />
                  }
                >
                  {t("chat:browser.install")}
                </DropdownMenuItem>
              )}
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <FullAccessDialog open={isAsking} onConfirm={handleConfirm} onCancel={handleCancel} />
    </>
  );
}
