import { useMutation, useQueryClient } from "@tanstack/react-query";
import { purgeDeleted } from "@/api/memory";
import { refreshMemory } from "../service";

export function usePurgeDeleted() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: purgeDeleted,
    onSettled: () => refreshMemory(queryClient),
  });
}
