import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createArtifact } from "@/api/artifacts";
import { LIST_KEY } from "../service";

export function useCreateArtifact() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createArtifact,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: LIST_KEY }),
  });
}
