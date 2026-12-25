import { CaretDownIcon, CheckIcon } from "@phosphor-icons/react";
import { Button } from "@/components/Button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/DropdownMenu";
import { useBrowserMode } from "@/hooks/useBrowserMode";
import { useT } from "@/i18n";
import { EXTENSION_INSTALL_URL, EXTENSION_STORE_URL, isBrowserEnabled } from "@/lib/browser/constants";
import { BrowserMode } from "@/lib/browser/models";

interface PermissionModePickerProps {
  /** The extension answered, so there is nothing to install. */
  browserConnected: boolean;
}

/** How much the assistant may do in the user's browser without asking; only where the browser feature is on. */
export function PermissionModePicker({ browserConnected }: PermissionModePickerProps) {
  const { t } = useT();
  const mode = useBrowserMode((state) => state.mode);
  const setMode = useBrowserMode((state) => state.setMode);

  if (!isBrowserEnabled()) return null;

  const modes = [
    { value: BrowserMode.Manual, name: t("chat:browser.mode.manual"), hint: t("chat:browser.mode.manualHint") },
    { value: BrowserMode.Auto, name: t("chat:browser.mode.auto"), hint: t("chat:browser.mode.autoHint") },
  ];
  const selected = modes.find((item) => item.value === mode) ?? modes[0];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="ghost" aria-label={t("chat:browser.mode.title")}>
            {selected.name}
            <CaretDownIcon aria-hidden />
          </Button>
        }
      />
      <DropdownMenuContent side="top" align="end" className="w-80">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t("chat:browser.mode.title")}</DropdownMenuLabel>
          {modes.map((item) => (
            <DropdownMenuItem key={item.value} onClick={() => setMode(item.value)}>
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
            <DropdownMenuItem
              render={
                <a href={EXTENSION_INSTALL_URL || EXTENSION_STORE_URL} target="_blank" rel="noreferrer" />
              }
            >
              {t("chat:browser.install")}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
