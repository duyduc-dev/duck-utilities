import { useQuery } from "@tanstack/react-query";
import { getServerHealth } from "@/api/admin";
import { SERVER_HEALTH_KEY, SERVER_REFRESH_MS } from "../service";

export const useServerHealth = () =>
  useQuery({
    queryKey: SERVER_HEALTH_KEY,
    queryFn: getServerHealth,
    refetchInterval: SERVER_REFRESH_MS,
    refetchOnWindowFocus: "always",
    // the next refresh is the retry, so a server that is away is said at once
    retry: false,
  });
