import type { SettingsSection } from "@/containers/SettingsDialog/models";
import { useT } from "@/i18n";
import { cn } from "@duckutils/ui-kit/lib/utils";
import type { SectionEntry } from "@/containers/SettingsDialog/models";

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
    <div className="flex shrink-0 flex-col gap-2 border-r p-3 sm:w-52 max-sm:border-r-0">
      <input
        type="search"
        aria-label={t("settings:search")}
        placeholder={t("settings:search")}
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
        className="h-9 w-full rounded-xl border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring"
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
              "flex shrink-0 items-center gap-2 rounded-xl px-3 py-1.5 text-left text-sm whitespace-nowrap outline-none hover:bg-accent focus-visible:bg-accent",
              active === id && "border border-edge bg-card font-medium shadow-[var(--highlight)]",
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
