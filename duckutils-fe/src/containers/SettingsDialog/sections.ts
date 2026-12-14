/* Apart from the rest, so the list of hash routes can read it without loading the dialog. */
export const SETTINGS_SECTIONS = ["account", "appearance", "memory", "usage", "data"] as const;

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];
