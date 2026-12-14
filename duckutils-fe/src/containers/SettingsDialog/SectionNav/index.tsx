import type { SettingsSection } from "../sections";
import { useT } from "@/i18n";
import { cn } from "@/lib/utils";
import type { SectionEntry } from "../models";

interface SectionNavProps {
  sections: SectionEntry[];
  active: SettingsSection | undefined;
  query: string;
  onQueryChange: (query: string) => void;
  onSelect: (section: SettingsSection) => void;
}

/** The search box and the sections: a column beside the settings, a row above them on a phone. */
export function SectionNav({ sections, active, query, onQueryChange, onSelect }: SectionNavProps) {
  const { t } = useT();

  return (
    <div className="flex shrink-0 flex-col gap-2 border-r p-3 sm:w-52 max-sm:border-r-0 max-sm:border-b">
      <input
        type="search"
        aria-label={t("settings:search")}
        placeholder={t("settings:search")}
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
        className="h-8 w-full rounded-lg border bg-background px-2.5 outline-none focus-visible:border-ring"
      />
      <nav
        aria-label={t("settings:sections.label")}
        className="flex gap-1 overflow-x-auto sm:flex-col"
      >
        {sections.map(({ id, labelKey, icon: SectionIcon }) => (
          <button
            key={id}
            type="button"
            data-tour={`settings-${id}`}
            aria-current={active === id ? "page" : undefined}
            onClick={() => onSelect(id)}
            className={cn(
              "flex shrink-0 items-center gap-2 rounded-lg px-2.5 py-1.5 text-left whitespace-nowrap outline-none hover:bg-muted focus-visible:bg-muted",
              active === id && "bg-muted font-semibold",
            )}
          >
            <SectionIcon aria-hidden className="size-4" />
            {t(labelKey)}
          </button>
        ))}
      </nav>
    </div>
  );
}
