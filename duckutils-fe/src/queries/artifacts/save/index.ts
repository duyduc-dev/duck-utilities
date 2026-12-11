import { useMutation, useQueryClient } from "@tanstack/react-query";
import { saveArtifact } from "@/api/artifacts";
import type { Artifact } from "@/api/artifacts/models";
import { artifactKey, LIST_KEY } from "../service";

export function useSaveArtifact() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: saveArtifact,
    onSuccess: (saved) => {
      queryClient.setQueryData<Artifact>(artifactKey(saved.id), saved);
      // the card in the library shows the start of the text
      void queryClient.invalidateQueries({ queryKey: LIST_KEY });
    },
  });
}
