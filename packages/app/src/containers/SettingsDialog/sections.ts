import type { SettingsSection } from "./models";

/* Apart from the rest, so the list of hash routes can read it without loading the dialog. */
export const SETTINGS_SECTIONS: SettingsSection[] = [
  "account",
  "appearance",
  "memory",
  "usage",
  "data",
  "browser",
];
