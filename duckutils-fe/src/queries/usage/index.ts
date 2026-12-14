import { useQuery } from "@tanstack/react-query";
import { getUsage } from "@/api/usage";

export function useUsage() {
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  // counted afresh each time it is looked at
  return useQuery({
    queryKey: ["usage", timeZone],
    queryFn: () => getUsage(timeZone),
    staleTime: 0,
  });
}
