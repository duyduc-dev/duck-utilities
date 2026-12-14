import { useQuery } from "@tanstack/react-query";
import { getDocument } from "@/api/memory";
import { documentKey } from "../service";

export const useDocument = (id: string) =>
  useQuery({ queryKey: documentKey(id), queryFn: () => getDocument(id), staleTime: 0 });
