import {
  DropdownMenuGroup,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@duckutils/ui-kit/components/DropdownMenu";
import { Language, setLanguage, useT } from "@/i18n";
import { cn } from "@duckutils/ui-kit/lib/utils";

// Each tile has its own fixed colours, the same in both themes and in every state of the row. The text colour is
// `!` because a highlighted row sets `focus:**:text-accent-foreground` on everything inside it, which is near white
// in the dark theme and would be unreadable on these pale tiles.
const LANGUAGES = [
  { code: Language.VI, tile: "bg-red-100 text-red-900!" },
  { code: Language.EN, tile: "bg-sky-100 text-sky-900!" },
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
