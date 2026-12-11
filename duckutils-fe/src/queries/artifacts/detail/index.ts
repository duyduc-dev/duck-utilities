import { useQuery } from "@tanstack/react-query";
import { getArtifact } from "@/api/artifacts";
import { artifactKey } from "../service";

export const useArtifact = (id: string | undefined) =>
  useQuery({
    queryKey: artifactKey(id ?? ""),
    queryFn: () => getArtifact(id as string),
    enabled: !!id,
  });
