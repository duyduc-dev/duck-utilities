// The client is built from the call that fetches the flags, so a test can give it a fake one.
import type { FeatureFlagKey, FeatureFlags } from "../../api/featureFlags/models.ts";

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

  /** True only when the flag is on. A request that fails counts as off. */
  async function isEnabled(key: FeatureFlagKey): Promise<boolean> {
    try {
      return (await flags())[key] === true;
    } catch {
      return false;
    }
  }

  return { isEnabled, reset };
}
