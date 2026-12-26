import { useMutation, useQueryClient } from "@tanstack/react-query";
import { setUserRoles } from "@/api/admin";
import { ADMIN_KEY } from "../service";

export function useSetUserRoles() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: setUserRoles,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ADMIN_KEY }),
  });
}
