import { queryOptions, useQuery } from "@tanstack/react-query";
import { fetchCurrentUser } from "@/api/auth";

const currentUserQuery = queryOptions({
  queryKey: ["auth", "me"],
  queryFn: fetchCurrentUser,
});

export const useCurrentUser = () => useQuery(currentUserQuery);
