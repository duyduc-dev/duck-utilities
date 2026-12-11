import { keepPreviousData, useQuery } from "@tanstack/react-query";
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
