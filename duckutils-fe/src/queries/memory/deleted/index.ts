import { useQuery } from "@tanstack/react-query";
import { listDeleted } from "@/api/memory";
import { DELETED_KEY } from "../service";

export const useDeletedDocuments = () =>
  useQuery({ queryKey: DELETED_KEY, queryFn: listDeleted, staleTime: 0 });
