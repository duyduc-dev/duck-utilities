// The client is built from the call that fetches the flags, so a test can give it a fake one.
import type { FeatureFlagKey, FeatureFlags } from "../../api/featureFlags/models.ts";

/** A flag of the answer. TODO remove once the server sends `claude_agent`: it still sends the old key `herdr_chat`. */
export function flagValue(flags: FeatureFlags["flags"], key: FeatureFlagKey): boolean | undefined {
  return flags[key] ?? (key === "claude_agent" ? flags.herdr_chat : undefined);
}

export function createFeatureFlagClient(fetchFlags: () => Promise<FeatureFlags>) {
  // the promise is kept, not the answer: two calls at the same time make one request
  let pending: Promise<FeatureFlags["flags"]> | null = null;

  function flags() {
    if (!pending) {
      const request: Promise<FeatureFlags["flags"]> = fetchFlags().then(
        (answer) => answer.flags,
        (error: unknown) => {
          // a failure is not kept: the next call asks again (unless a reset already made a newer request)
          if (pending === request) pending = null;
          throw error;
        },
      );
      pending = request;
    }
    return pending;
  }

  /** Forgets the answer: the flags depend on the user, so the next call asks again. */
  function reset() {
    pending = null;
  }

  /** The flag as the server sent it; undefined when it is missing or the flags did not load. */
  async function valueOf(key: FeatureFlagKey): Promise<boolean | undefined> {
    try {
      return flagValue(await flags(), key);
    } catch {
      return undefined;
    }
  }

  /** True only when the flag is on. A request that fails counts as off. */
  async function isEnabled(key: FeatureFlagKey): Promise<boolean> {
    try {
      return flagValue(await flags(), key) === true;
    } catch {
      return false;
    }
  }

  return { isEnabled, valueOf, reset };
}
