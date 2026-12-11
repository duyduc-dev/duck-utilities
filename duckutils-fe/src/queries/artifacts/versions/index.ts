import { useQuery } from "@tanstack/react-query";
import { listArtifactVersions } from "@/api/artifacts";
import { versionsKey } from "../service";

export const useArtifactVersions = (id: string) =>
  useQuery({
    queryKey: versionsKey(id),
    queryFn: () => listArtifactVersions(id),
    // every save and every assistant edit can add one
    staleTime: 0,
  });
