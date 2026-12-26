import { useQuery } from "@tanstack/react-query";
import { listDocuments } from "@/api/memory";
import { DOCUMENTS_KEY } from "../service";

// read again each time: the assistant changes them
export const useDocuments = () =>
  useQuery({ queryKey: DOCUMENTS_KEY, queryFn: listDocuments, staleTime: 0 });
