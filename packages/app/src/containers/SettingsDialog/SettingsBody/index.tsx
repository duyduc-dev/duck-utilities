import { useState } from "react";
import { usePlatform } from "@duckutils/platform/react";
import { useT } from "@/i18n";
import type { SettingsSection } from "../models";
import { AccountSection } from "./AccountSection";
import { AppearanceSection } from "./AppearanceSection";
import { BrowserSection } from "./BrowserSection";
import { SECTIONS } from "../constants";
import { DataSection } from "./DataSection";
import { MemorySection } from "./MemorySection";
import { Documents } from "./Documents";
import { SectionNav } from "./SectionNav";
import { searchSections, settingFilter } from "../service";
import { UsageSection } from "./UsageSection";

const SECTION_VIEWS = {
  account: AccountSection,
  appearance: AppearanceSection,
  memory: MemorySection,
  usage: UsageSection,
  data: DataSection,
  browser: BrowserSection,
};

interface SettingsBodyProps {
  section: SettingsSection;
  /** A view inside the section, in its place. */
  view: string | undefined;
  documentId: string | undefined;
  onSelect: (section: SettingsSection) => void;
}

export function SettingsBody({ section, view, documentId, onSelect }: SettingsBodyProps) {
  const { t } = useT();
  const [query, setQuery] = useState("");
  // pairing the browser with the app is for the desktop, where the extension is not on the same page
  const hasPairing = !!usePlatform().browser?.pairing;
  const available = SECTIONS.filter(({ id }) => id !== "browser" || hasPairing);
  const sections = searchSections(available, query, t);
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
      {shown?.id === "memory" && view === "documents" ? (
        <Documents documentId={documentId} />
      ) : (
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
      )}
    </div>
  );
}
