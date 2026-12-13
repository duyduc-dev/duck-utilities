import type { PageSettings } from "@/api/artifacts/models";
import type { PRESETS, SIDES } from "./constants";

export type Margins = Pick<PageSettings, (typeof SIDES)[number][0]>;

export type MarginPreset = (typeof PRESETS)[number];
