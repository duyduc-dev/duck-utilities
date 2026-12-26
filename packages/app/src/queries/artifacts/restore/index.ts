import { useMutation, useQueryClient } from "@tanstack/react-query";
import { restoreArtifact } from "@/api/artifacts";
import type { Artifact } from "@/api/artifacts/models";
import { artifactKey, LIST_KEY, versionsKey } from "../service";

export function useRestoreArtifact() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: restoreArtifact,
    onSuccess: (restored) => {
      queryClient.setQueryData<Artifact>(artifactKey(restored.id), restored);
      void queryClient.invalidateQueries({ queryKey: versionsKey(restored.id) });
      void queryClient.invalidateQueries({ queryKey: LIST_KEY });
    },
  });
}
