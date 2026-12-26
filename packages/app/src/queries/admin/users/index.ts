import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { listUsers } from "@/api/admin";
import type { UserFilter } from "@/api/admin/models";
import { ONLINE_REFRESH_MS, USERS_KEY } from "../service";

export const useAdminUsers = (filter: UserFilter) =>
  useQuery({
    queryKey: [...USERS_KEY, filter],
    queryFn: () => listUsers(filter),
    placeholderData: keepPreviousData,
    refetchInterval: ONLINE_REFRESH_MS,
    // coming back to the page shows who is online now, not who was
    refetchOnWindowFocus: "always",
  });
