import { useMutation, useQueryClient } from "@tanstack/react-query";
import { deleteDocument } from "@/api/memory";
import { DELETED_KEY, DOCUMENTS_KEY, SUGGESTIONS_KEY } from "../service";

export function useRemoveDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteDocument,
    // the list only: reading the removed document again would fail
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: DOCUMENTS_KEY, exact: true }),
        queryClient.invalidateQueries({ queryKey: DELETED_KEY }),
        queryClient.invalidateQueries({ queryKey: SUGGESTIONS_KEY }),
      ]),
  });
}
