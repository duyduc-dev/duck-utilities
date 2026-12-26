import {
  SEGMENTED_LIST,
  SEGMENTED_TAB,
  SEGMENTED_TAB_ACTIVE,
} from "@duckutils/ui-kit/components/Tabs/segmented";
import { useState, type ReactNode } from "react";
import { useT } from "@/i18n";
import { cn } from "@duckutils/ui-kit/lib/utils";
import type { RibbonTab, RibbonTabOption } from "./models";

const TABS: RibbonTabOption[] = [
  { name: "home", labelKey: "artifacts:ribbon.home", tour: "tabHome" },
  { name: "layout", labelKey: "artifacts:ribbon.layout", tour: "tabLayout" },
];

interface RibbonProps {
  shown: boolean;
  /** The last save of the setup did not get through. */
  failed: boolean;
  home: ReactNode;
  layout: ReactNode;
}

/** Word's ribbon: tabs of commands under the document's header, which can be put away. */
export function Ribbon({ shown, failed, home, layout }: RibbonProps) {
  const { t } = useT();
  const [tab, setTab] = useState<RibbonTab>("home");
  // the commands are drawn, and loaded, from the first time the ribbon is shown
  const [opened, setOpened] = useState(shown);
  if (shown && !opened) setOpened(true);

  return (
    // the height goes to nothing and back, so showing and hiding slides
    <div
      inert={!shown}
      className={cn(
        "grid shrink-0 grid-cols-[minmax(0,1fr)] transition-[grid-template-rows,visibility] duration-200 ease-out motion-reduce:transition-none",
        shown ? "visible grid-rows-[1fr]" : "invisible grid-rows-[0fr]",
      )}
    >
      <div className="min-h-0 overflow-hidden">
        <div className="px-3 pt-3">
          <div data-ribbon className="overflow-hidden rounded-2xl border border-edge bg-card">
            <div className="flex items-center gap-2 p-2">
              <div role="tablist" className={SEGMENTED_LIST}>
                {TABS.map(({ name, labelKey, tour }) => (
                  <button
                    key={name}
                    type="button"
                    role="tab"
                    data-tour={tour}
                    aria-selected={tab === name}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => setTab(name)}
                    className={cn(
                      SEGMENTED_TAB,
                      "py-1 text-xs",
                      tab === name && SEGMENTED_TAB_ACTIVE,
                    )}
                  >
                    {t(labelKey)}
                  </button>
                ))}
              </div>
              {failed ? (
                <p role="alert" className="ml-auto truncate text-xs text-destructive">
                  {t("artifacts:pageSetup.saveFailed")}
                </p>
              ) : null}
            </div>
            <div
              role="toolbar"
              aria-label={t("artifacts:pageSetup.title")}
              className="flex items-stretch overflow-x-auto border-t border-edge py-1 whitespace-nowrap"
            >
              {opened ? (tab === "home" ? home : layout) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
