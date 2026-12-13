import { DEFAULT_PAGE_SETTINGS } from "@/utilities/pageSettings";
import { marginsOf, same } from "./service";

export const SIDES = [
  ["marginTop", "artifacts:pageSetup.top"],
  ["marginBottom", "artifacts:pageSetup.bottom"],
  ["marginLeft", "artifacts:pageSetup.left"],
  ["marginRight", "artifacts:pageSetup.right"],
] as const;

/** As Word offers them, in millimetres. */
export const PRESETS = [
  { labelKey: "artifacts:ribbon.marginDefault", margins: marginsOf(DEFAULT_PAGE_SETTINGS) },
  { labelKey: "artifacts:ribbon.marginNormal", margins: same(25.4) },
  { labelKey: "artifacts:ribbon.marginNarrow", margins: same(12.7) },
] as const;
