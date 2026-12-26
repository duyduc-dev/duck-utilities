import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createDocument } from "@/api/memory";
import { refreshMemory } from "../service";

export function useCreateDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createDocument,
    // also after a failure: what is shown may be what was out of date
    onSettled: () => refreshMemory(queryClient),
  });
}
