import dayjs from "@/lib/dayjs";
import { useQuery } from "@tanstack/react-query";
import { getUsage } from "@/api/usage";
import { USAGE_KEY } from "./service";

export function useUsage() {
  const timeZone = dayjs.tz.guess();
  // counted afresh each time it is looked at
  return useQuery({
    queryKey: [...USAGE_KEY, timeZone],
    queryFn: () => getUsage(timeZone),
    staleTime: 0,
  });
}
