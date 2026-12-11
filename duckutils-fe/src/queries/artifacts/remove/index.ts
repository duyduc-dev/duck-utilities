import { useMutation, useQueryClient } from "@tanstack/react-query";
import { deleteArtifact } from "@/api/artifacts";
import { artifactKey, chatsKey, LIST_KEY } from "../service";

export function useDeleteArtifact() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteArtifact,
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: artifactKey(id) });
      queryClient.removeQueries({ queryKey: chatsKey(id) });
      void queryClient.invalidateQueries({ queryKey: LIST_KEY });
    },
  });
}
