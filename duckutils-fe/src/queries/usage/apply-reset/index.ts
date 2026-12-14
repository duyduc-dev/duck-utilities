import { useMutation, useQueryClient } from "@tanstack/react-query";
import { applyReset } from "@/api/usage";
import { LIMITS_KEY } from "../service";

export function useApplyReset() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: applyReset,
    onSuccess: (limits) => queryClient.setQueryData(LIMITS_KEY, limits),
    // a reset that was refused may be gone already
    onError: () => queryClient.invalidateQueries({ queryKey: LIMITS_KEY }),
  });
}
