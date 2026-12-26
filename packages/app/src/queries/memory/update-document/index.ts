import { useMutation, useQueryClient } from "@tanstack/react-query";
import { updateDocument } from "@/api/memory";
import { refreshMemory } from "../service";

export function useUpdateDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateDocument,
    // also after a failure: what is shown may be what was out of date
    onSettled: () => refreshMemory(queryClient),
  });
}
