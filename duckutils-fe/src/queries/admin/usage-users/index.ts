import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { listUsageUsers } from "@/api/admin";
import type { UsageUserFilter } from "@/api/admin/models";
import { USAGE_USERS_KEY } from "../service";

export const useUsageUsers = (filter: UsageUserFilter) =>
  useQuery({
    queryKey: [...USAGE_USERS_KEY, filter],
    queryFn: () => listUsageUsers(filter),
    placeholderData: keepPreviousData,
  });
