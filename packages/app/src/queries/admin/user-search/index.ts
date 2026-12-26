import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { listUsers } from "@/api/admin";
import { USERS_KEY } from "../service";

/** The users whose email or name has the text; nothing is asked while the text is empty. */
export const useUserSearch = (query: string) =>
  useQuery({
    queryKey: [...USERS_KEY, "search", query],
    queryFn: () => listUsers({ query, active: "", role: "", page: 0 }),
    enabled: query.length > 0,
    placeholderData: keepPreviousData,
  });
