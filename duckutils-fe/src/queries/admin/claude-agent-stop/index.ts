import { useMutation, useQueryClient } from "@tanstack/react-query";
import { stopClaudeAgent } from "@/api/admin";
import { ADMIN_KEY } from "../service";

export function useStopClaudeAgent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: stopClaudeAgent,
    // read again after a refusal too: the agent is then gone or busy
    onSettled: () => queryClient.invalidateQueries({ queryKey: ADMIN_KEY }),
  });
}
