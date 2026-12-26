import { getFeatureFlags } from "@/api/featureFlags";
import { type FeatureFlags, FeatureFlagKey } from "@/api/featureFlags/models";
import { createFeatureFlagClient, flagValue } from "./client";

/*
 * The flags are fetched the first time one is asked for, and kept until the page is reloaded or the
 * user changes (resetFeatureFlags): the answer is the one for the signed-in user.
 */
const client = createFeatureFlagClient(getFeatureFlags);

/** Whether the chat is answered by an agent through Herdr (the flag `claude_agent`, once `herdr_chat`). */
export const isHerdrToolEnabled = () => client.isEnabled(FeatureFlagKey.ClaudeAgent);

/** Whether a flag is on in the flags the page has: on unless the server says it is off (missing or not loaded counts as on). */
export const isOnByDefault = (flags: FeatureFlags["flags"] | undefined, key: FeatureFlagKey) =>
  flags ? flagValue(flags, key) !== false : true;

/** Call when the user changes: a login, a logout, or an admin signing in as a user or leaving. */
export const resetFeatureFlags = () => client.reset();
