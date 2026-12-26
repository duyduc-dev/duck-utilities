import type { PageSettings } from "@/api/artifacts/models";
import type { TextKey } from "@/i18n/models";

export type MarginSide = "marginTop" | "marginBottom" | "marginLeft" | "marginRight";

export type Margins = Pick<PageSettings, MarginSide>;

/** A side of the page and the name of its field. */
export type MarginSideRow = [MarginSide, TextKey];

export interface MarginPreset {
  labelKey: TextKey;
  margins: Margins;
}
