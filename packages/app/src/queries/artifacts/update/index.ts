import { useMutation, useQueryClient } from "@tanstack/react-query";
import { updateArtifact } from "@/api/artifacts";
import type { Artifact } from "@/api/artifacts/models";
import { artifactKey, LIST_KEY } from "../service";

export function useUpdateArtifact() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateArtifact,
    onSuccess: ({ id, title, pinned }) => {
      // the open copy keeps its version: renaming and pinning do not change it
      queryClient.setQueryData<Artifact>(
        artifactKey(id),
        (artifact) => artifact && { ...artifact, title, pinned },
      );
      void queryClient.invalidateQueries({ queryKey: LIST_KEY });
    },
  });
}
