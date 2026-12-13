import { useState, type ReactNode } from "react";
import { useT } from "@/i18n";
import { cn } from "@/lib/utils";

const TABS = [
  ["home", "artifacts:ribbon.home"],
  ["layout", "artifacts:ribbon.layout"],
] as const;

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
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("home");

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
        <div data-ribbon className="border-b bg-card">
          <div className="flex items-center gap-1 px-2">
            <div role="tablist" className="flex gap-1">
              {TABS.map(([name, labelKey]) => (
                <button
                  key={name}
                  type="button"
                  role="tab"
                  aria-selected={tab === name}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => setTab(name)}
                  className={cn(
                    "border-b-2 border-transparent px-3 py-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:bg-muted",
                    tab === name && "border-primary font-semibold text-foreground",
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
            className="flex items-stretch overflow-x-auto border-t py-1 whitespace-nowrap"
          >
            {tab === "home" ? home : layout}
          </div>
        </div>
      </div>
    </div>
  );
}
