import { useQuery } from "@tanstack/react-query";
import { listVersions } from "@/api/memory";
import { versionsKey } from "../service";

export const useVersions = (id: string) =>
  useQuery({ queryKey: versionsKey(id), queryFn: () => listVersions(id), staleTime: 0 });
