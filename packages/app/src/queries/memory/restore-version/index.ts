import { useMutation, useQueryClient } from "@tanstack/react-query";
import { restoreVersion } from "@/api/memory";
import { refreshMemory } from "../service";

export function useRestoreVersion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: restoreVersion,
    onSettled: () => refreshMemory(queryClient),
  });
}
