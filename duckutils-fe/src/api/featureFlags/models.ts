/** The flags the code asks for. The admin page lists whatever the server sends, so its keys stay strings. */
export enum FeatureFlagKey {
  HerdrChat = "herdr_chat",
  BrowserTools = "browser_tools",
  /** On unless an admin turns it off; the server uses it, and the page does not ask for it. */
  PromptCache = "prompt_cache",
}

/** What every logged-in user can read: the flags by key. A flag the server does not send is missing. */
export interface FeatureFlags {
  flags: Partial<Record<FeatureFlagKey, boolean>>;
}

/** Who gets a flag that is on. */
export enum FeatureFlagAudience {
  All = "ALL",
  OnlyListed = "ONLY_LISTED",
  AllExceptListed = "ALL_EXCEPT_LISTED",
}

/** A user in the list of a flag. */
export interface FlagUser {
  id: string;
  email: string;
  name: string | null;
}

/** A flag as the admin page lists it. */
export interface AdminFeatureFlag {
  key: string;
  enabled: boolean;
  description: string;
  updatedAt: string | null;
  /** The email of the admin who last changed it; empty for a change made in the database. */
  updatedBy: string | null;
  audience: FeatureFlagAudience;
  /** The users the audience names; unused when the audience is everyone. */
  users: FlagUser[];
}

/** What a save sends: the whole state of the flag, not a part. */
export interface FeatureFlagChange {
  enabled: boolean;
  audience: FeatureFlagAudience;
  userIds: string[];
}
