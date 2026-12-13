import {
  DropdownMenuGroup,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@/components/DropdownMenu";
import { Language, setLanguage, useT } from "@/i18n";
import { cn } from "@/lib/utils";

const LANGUAGES = [
  { code: Language.VI, tile: "bg-red-100 text-red-900" },
  { code: Language.EN, tile: "bg-slate-200 text-slate-800" },
];

/** The languages of the app, inside a menu; each is named in its own language. */
export function LanguageOptions() {
  const { t, language } = useT();

  return (
    <DropdownMenuGroup>
      <DropdownMenuRadioGroup value={language} onValueChange={setLanguage}>
        {LANGUAGES.map(({ code, tile }) => (
          <DropdownMenuRadioItem key={code} value={code} lang={code}>
            <span
              aria-hidden
              className={cn(
                "flex size-6 items-center justify-center rounded-md text-[10px] font-semibold uppercase",
                tile,
              )}
            >
              {code}
            </span>
            {t(`common:language.${code}`)}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </DropdownMenuGroup>
  );
}
