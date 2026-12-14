import { useMutation, useQueryClient } from "@tanstack/react-query";
import { editMemory } from "@/api/memory";
import { USAGE_KEY } from "@/queries/usage/service";
import { refreshMemory } from "../service";

export function useEditMemory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: editMemory,
    onSettled: () => {
      void refreshMemory(queryClient);
      // the model's work counts against the limits
      void queryClient.invalidateQueries({ queryKey: USAGE_KEY });
    },
  });
}
