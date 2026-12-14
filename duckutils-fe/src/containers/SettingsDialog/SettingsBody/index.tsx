import { useState } from "react";
import { useT } from "@/i18n";
import type { SettingsSection } from "../sections";
import { AccountSection } from "../AccountSection";
import { AppearanceSection } from "../AppearanceSection";
import { SECTIONS } from "../constants";
import { DataSection } from "../DataSection";
import { SectionNav } from "../SectionNav";
import { searchSections, settingFilter } from "../service";
import { UsageSection } from "../UsageSection";

const SECTION_VIEWS = {
  account: AccountSection,
  appearance: AppearanceSection,
  usage: UsageSection,
  data: DataSection,
};

interface SettingsBodyProps {
  section: SettingsSection;
  onSelect: (section: SettingsSection) => void;
}

export function SettingsBody({ section, onSelect }: SettingsBodyProps) {
  const { t } = useT();
  const [query, setQuery] = useState("");
  const sections = searchSections(SECTIONS, query, t);
  // a search that leaves out the section asked for shows the first one it did find
  const shown = sections.find(({ id }) => id === section) ?? sections[0];
  const View = shown ? SECTION_VIEWS[shown.id] : null;

  return (
    <div className="flex min-h-0 flex-1 max-sm:flex-col">
      <SectionNav
        sections={sections}
        active={shown?.id}
        query={query}
        onQueryChange={setQuery}
        onSelect={onSelect}
      />
      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto px-5">
        {shown && View ? (
          <section aria-label={t(shown.labelKey)} className="divide-y">
            <View shows={settingFilter(shown, query, t)} />
          </section>
        ) : (
          <p role="status" className="py-4 text-muted-foreground">
            {t("settings:noResults")}
          </p>
        )}
      </div>
    </div>
  );
}
