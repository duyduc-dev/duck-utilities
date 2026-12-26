import { useMutation, useQueryClient } from "@tanstack/react-query";
import { acceptSuggestion, dismissSuggestion } from "@/api/memory";
import { refreshMemory } from "../service";

/**
 * Saves or dismisses a change that waits for the user. The chat is not read again: its line then says what
 * was answered, where a fresh copy would only drop it.
 */
export function useAnswerSuggestion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, accept }: { id: string; accept: boolean }) =>
      accept ? acceptSuggestion(id) : dismissSuggestion(id),
    onSettled: () => refreshMemory(queryClient),
  });
}
