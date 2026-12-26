import type { Icon } from "@phosphor-icons/react";
import type { TextKey } from "@/i18n/models";

export interface SectionEntry {
  id: SettingsSection;
  labelKey: TextKey;
  icon: Icon;
  /** The names of its settings, which the search looks in. */
  settings: TextKey[];
}

/** Whether a setting of the section on screen passes the search. */
export type Shows = (labelKey: TextKey) => boolean;

export type SettingsSection = "account" | "appearance" | "memory" | "usage" | "data" | "browser";
