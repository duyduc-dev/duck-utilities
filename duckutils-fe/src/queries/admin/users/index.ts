import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { listUsers } from "@/api/admin";
import type { UserFilter } from "@/api/admin/models";
import { USERS_KEY } from "../service";

export const useAdminUsers = (filter: UserFilter) =>
  useQuery({
    queryKey: [...USERS_KEY, filter],
    queryFn: () => listUsers(filter),
    placeholderData: keepPreviousData,
  });
