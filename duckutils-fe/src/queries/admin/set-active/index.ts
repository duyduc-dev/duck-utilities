import { useMutation, useQueryClient } from "@tanstack/react-query";
import { setUserActive } from "@/api/admin";
import { ADMIN_KEY } from "../service";

export function useSetUserActive() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: setUserActive,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ADMIN_KEY }),
  });
}
