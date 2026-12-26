import { useMutation, useQueryClient } from "@tanstack/react-query";
import { restoreDeleted } from "@/api/memory";
import { refreshMemory } from "../service";

export function useRestoreDeleted() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: restoreDeleted,
    onSettled: () => refreshMemory(queryClient),
  });
}
