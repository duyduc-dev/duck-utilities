/** The flags the code asks for. The admin page lists whatever the server sends, so its keys stay strings. */
export enum FeatureFlagKey {
  HerdrChat = "herdr_chat",
  BrowserTools = "browser_tools",
}

/** What every logged-in user can read: the flags by key. A flag the server does not send is missing. */
export interface FeatureFlags {
  flags: Partial<Record<FeatureFlagKey, boolean>>;
}

/** A flag as the admin page lists it. */
export interface AdminFeatureFlag {
  key: string;
  enabled: boolean;
  description: string;
  updatedAt: string | null;
  /** The email of the admin who last changed it; empty for a change made in the database. */
  updatedBy: string | null;
}
