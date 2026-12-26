import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { listArtifacts } from "@/api/artifacts";
import { listKey } from "../service";

export const useArtifacts = (query: string, enabled = true) =>
  useQuery({
    queryKey: listKey(query),
    queryFn: () => listArtifacts(query),
    enabled,
    placeholderData: keepPreviousData,
    // opening a document or sending a message changes the order and the counts, so refetch on mount
    staleTime: 0,
  });

/** The documents whose title has these words, as the server has them now. */
export function useFindArtifacts() {
  const queryClient = useQueryClient();
  return (query: string) =>
    queryClient.fetchQuery({
      queryKey: listKey(query),
      queryFn: () => listArtifacts(query),
      staleTime: 0,
    });
}
