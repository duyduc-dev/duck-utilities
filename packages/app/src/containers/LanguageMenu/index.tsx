import { GlobeIcon } from "@phosphor-icons/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@duckutils/ui-kit/components/DropdownMenu";
import { LanguageOptions } from "@/containers/LanguageOptions";
import { useT } from "@/i18n";

/** The language switcher of the screens without a user menu. */
export function LanguageMenu() {
  const { t, language } = useT();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" aria-label={t("common:language.label")} />}
      >
        <GlobeIcon />
        <span className="uppercase">{language}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <LanguageOptions />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
