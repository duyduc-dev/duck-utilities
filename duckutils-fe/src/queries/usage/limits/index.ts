import { useQuery } from "@tanstack/react-query";
import { getUsageLimits } from "@/api/usage";
import { LIMITS_KEY } from "../service";

export const useUsageLimits = () =>
  useQuery({ queryKey: LIMITS_KEY, queryFn: getUsageLimits, staleTime: 0 });
