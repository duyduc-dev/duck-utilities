import { useMutation, useQueryClient } from "@tanstack/react-query";
import { saveArtifact } from "@/api/artifacts";
import type { Artifact } from "@/api/artifacts/models";
import { artifactKey } from "../service";

export function useSaveArtifact() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: saveArtifact,
    onSuccess: (saved) => queryClient.setQueryData<Artifact>(artifactKey(saved.id), saved),
  });
}
