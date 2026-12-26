import { useQuery } from "@tanstack/react-query";
import { listAdminFeatureFlags } from "@/api/featureFlags";
import { FEATURE_FLAGS_KEY } from "../service";

export const useAdminFeatureFlags = () =>
  useQuery({ queryKey: FEATURE_FLAGS_KEY, queryFn: listAdminFeatureFlags });
