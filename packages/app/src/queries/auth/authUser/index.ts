import { queryOptions, useQuery } from "@tanstack/react-query";
import { fetchCurrentUser } from "@/api/auth";

export const currentUserQuery = queryOptions({
  queryKey: ["auth", "me"],
  queryFn: fetchCurrentUser,
});

export const useCurrentUser = () => useQuery(currentUserQuery);
