// The client is built from the call that fetches the flags, so a test can give it a fake one.
import type { FeatureFlagKey, FeatureFlags } from "../../api/featureFlags/models.ts";

export function createFeatureFlagClient(fetchFlags: () => Promise<FeatureFlags>) {
  // the promise is kept, not the answer: two calls at the same time make one request
  let pending: Promise<FeatureFlags["flags"]> | null = null;

  function flags() {
    if (!pending) {
      pending = fetchFlags().then(
        (answer) => answer.flags,
        (error: unknown) => {
          // a failure is not kept: the next call asks again
          pending = null;
          throw error;
        },
      );
    }
    return pending;
  }

  /** True only when the flag is on. A request that fails counts as off. */
  async function isEnabled(key: FeatureFlagKey): Promise<boolean> {
    try {
      return (await flags())[key] === true;
    } catch {
      return false;
    }
  }

  return { isEnabled };
}
