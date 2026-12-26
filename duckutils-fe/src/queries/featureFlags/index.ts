import { useQuery } from "@tanstack/react-query";
import { getFeatureFlags } from "@/api/featureFlags";
import { FeatureFlagKey } from "@/api/featureFlags/models";
import { isOnByDefault } from "@/utilities/featureFlags";

export const USER_FLAGS_KEY = ["feature-flags", "me"];

/** The flags of the signed-in user. */
export const useFeatureFlags = () =>
  useQuery({ queryKey: USER_FLAGS_KEY, queryFn: getFeatureFlags, staleTime: 5 * 60_000 });

/** Whether the Claude agent models may be shown: on while the flags are loading, failed, or missing the flag. */
export function useClaudeAgentEnabled() {
  const flags = useFeatureFlags();
  return isOnByDefault(flags.data?.flags, FeatureFlagKey.ClaudeAgent);
}
