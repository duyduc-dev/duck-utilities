import type { TextKey } from "@/i18n/models";

export type RibbonTab = "home" | "layout";

export interface RibbonTabOption {
  name: RibbonTab;
  labelKey: TextKey;
  /** What the guided tour calls the tab. */
  tour: string;
}
